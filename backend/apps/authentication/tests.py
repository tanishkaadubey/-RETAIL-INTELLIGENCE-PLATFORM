import io
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from apps.stores.models import Store
from .models import User, UserAuditLog


class AuthAndRoleTests(APITestCase):
    """Verify SimpleJWT login, profile endpoint, and Admin vs StoreManager store scoping."""

    def setUp(self):
        self.store_a = Store.objects.create(name="Store Alpha")
        self.store_b = Store.objects.create(name="Store Beta")

        self.admin = User.objects.create_user(
            username="admin_user",
            email="admin@example.com",
            password="StrongPass123!",
            role=User.Role.ADMIN,
        )
        self.manager = User.objects.create_user(
            username="manager_a",
            email="manager@example.com",
            password="StrongPass123!",
            role=User.Role.STORE_MANAGER,
            store=self.store_a,
        )

    def _login(self, email, password):
        return self.client.post(
            reverse("token_obtain_pair"),
            {"email": email, "password": password},
            format="json",
        )

    def test_login_returns_tokens_and_user_role(self):
        resp = self._login("manager@example.com", "StrongPass123!")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)
        self.assertEqual(resp.data["user"]["role"], User.Role.STORE_MANAGER)
        self.assertEqual(resp.data["user"]["store_id"], self.store_a.id)

    def test_me_requires_authentication(self):
        resp = self.client.get(reverse("auth_me"))
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

        login_resp = self._login("admin@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")
        me_resp = self.client.get(reverse("auth_me"))
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data["role"], User.Role.ADMIN)

    def test_admin_sees_all_stores(self):
        login_resp = self._login("admin@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")
        resp = self.client.get(reverse("store_list"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        names = [item["name"] for item in resp.data]
        self.assertEqual(names, ["Store Alpha", "Store Beta"])

    def test_store_manager_sees_only_own_store(self):
        login_resp = self._login("manager@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")
        resp = self.client.get(reverse("store_list"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        names = [item["name"] for item in resp.data]
        self.assertEqual(names, ["Store Alpha"])

    def test_store_manager_without_store_sees_no_stores(self):
        unassigned = User.objects.create_user(
            username="manager_none",
            email="manager_none@example.com",
            password="StrongPass123!",
            role=User.Role.STORE_MANAGER,
            store=None,
        )
        login_resp = self._login(unassigned.email, "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")
        resp = self.client.get(reverse("store_list"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data, [])

    def test_stores_requires_authentication(self):
        resp = self.client.get(reverse("store_list"))
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_login_rejects_wrong_password_and_inactive_user(self):
        bad_pw = self._login("admin@example.com", "WrongPassword!")
        self.assertEqual(bad_pw.status_code, status.HTTP_401_UNAUTHORIZED)

        self.manager.is_active = False
        self.manager.save(update_fields=["is_active"])
        inactive = self._login("manager@example.com", "StrongPass123!")
        self.assertEqual(inactive.status_code, status.HTTP_401_UNAUTHORIZED)

    def _create_test_image(self, filename="avatar.png", color="blue"):
        buf = io.BytesIO()
        image = Image.new("RGB", (32, 32), color=color)
        image.save(buf, format="PNG")
        buf.seek(0)
        return SimpleUploadedFile(filename, buf.read(), content_type="image/png")

    def test_profile_update_name_and_readonly_fields_for_store_manager(self):
        login_resp = self._login("manager@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")

        restricted_resp = self.client.patch(
            reverse("auth_me"),
            {"email": "hacked@example.com", "role": User.Role.ADMIN},
            format="json",
        )
        self.assertEqual(restricted_resp.status_code, status.HTTP_403_FORBIDDEN)

        resp = self.client.patch(
            reverse("auth_me"),
            {"name": "Updated Manager Name"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["name"], "Updated Manager Name")
        self.assertEqual(resp.data["email"], "manager@example.com")
        self.assertEqual(resp.data["role"], User.Role.STORE_MANAGER)

    def test_admin_self_profile_edit_and_last_admin_protection(self):
        login_resp = self._login("admin@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")

        # Duplicate email rejected
        dup_resp = self.client.patch(
            reverse("auth_me"),
            {"email": "manager@example.com"},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Last active Admin cannot demote themselves
        demote_resp = self.client.patch(
            reverse("auth_me"),
            {"role": User.Role.STORE_MANAGER, "store_id": self.store_a.id},
            format="json",
        )
        self.assertEqual(demote_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid Admin name + email update
        ok_resp = self.client.patch(
            reverse("auth_me"),
            {"name": "Primary Admin", "email": "primary.admin@example.com"},
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_resp.data["name"], "Primary Admin")
        self.assertEqual(ok_resp.data["email"], "primary.admin@example.com")
        self.assertTrue(
            UserAuditLog.objects.filter(
                target_user=self.admin, action="SELF_PROFILE_UPDATED"
            ).exists()
        )

    def test_admin_user_management_permissions_and_crud(self):
        # Store Manager cannot access user management
        mgr_login = self._login("manager@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {mgr_login.data['access']}")
        forbidden_resp = self.client.get(reverse("admin_user_list_create"))
        self.assertEqual(forbidden_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Admin creates a new StoreManager
        admin_login = self._login("admin@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_login.data['access']}")

        missing_store = self.client.post(
            reverse("admin_user_list_create"),
            {
                "name": "No Store Manager",
                "email": "nostore@example.com",
                "role": User.Role.STORE_MANAGER,
                "password": "StrongPass123!",
            },
            format="json",
        )
        self.assertEqual(missing_store.status_code, status.HTTP_400_BAD_REQUEST)

        create_resp = self.client.post(
            reverse("admin_user_list_create"),
            {
                "name": "Bhopal Manager",
                "email": "bhopal@example.com",
                "role": User.Role.STORE_MANAGER,
                "store_id": self.store_b.id,
                "password": "StrongPass123!",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertNotIn("password", create_resp.data)
        created_id = create_resp.data["id"]

        # Duplicate email rejected
        dup_create = self.client.post(
            reverse("admin_user_list_create"),
            {
                "name": "Duplicate",
                "email": "BHOPAL@example.com",
                "role": User.Role.ADMIN,
                "password": "StrongPass123!",
            },
            format="json",
        )
        self.assertEqual(dup_create.status_code, status.HTTP_400_BAD_REQUEST)

        # Search and filter
        list_resp = self.client.get(
            reverse("admin_user_list_create"),
            {"search": "bhopal", "role": User.Role.STORE_MANAGER},
        )
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["count"], 1)

        # Deactivate & last-Admin protection
        deactivate_mgr = self.client.patch(
            reverse("admin_user_detail", kwargs={"user_id": created_id}),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(deactivate_mgr.status_code, status.HTTP_200_OK)
        self.assertFalse(deactivate_mgr.data["is_active"])

        deactivate_last_admin = self.client.patch(
            reverse("admin_user_detail", kwargs={"user_id": self.admin.id}),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(deactivate_last_admin.status_code, status.HTTP_400_BAD_REQUEST)

        # Admin password reset
        reset_resp = self.client.post(
            reverse("admin_user_reset_password", kwargs={"user_id": created_id}),
            {
                "new_password": "ResetStrongPass789!",
                "confirm_password": "ResetStrongPass789!",
            },
            format="json",
        )
        self.assertEqual(reset_resp.status_code, status.HTTP_200_OK)

    def test_profile_photo_upload_and_removal(self):
        login_resp = self._login("admin@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")

        upload_resp = self.client.patch(
            reverse("auth_me"),
            {"profile_picture": self._create_test_image()},
            format="multipart",
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(upload_resp.data["profile_picture"])

        remove_resp = self.client.patch(
            reverse("auth_me"),
            {"remove_profile_picture": True},
            format="json",
        )
        self.assertEqual(remove_resp.status_code, status.HTTP_200_OK)
        self.assertIsNone(remove_resp.data["profile_picture"])

    def test_change_password_validation_and_success(self):
        login_resp = self._login("admin@example.com", "StrongPass123!")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")

        bad_current = self.client.post(
            reverse("auth_change_password"),
            {
                "current_password": "WrongPassword!",
                "new_password": "NewStrongPass456!",
                "confirm_password": "NewStrongPass456!",
            },
            format="json",
        )
        self.assertEqual(bad_current.status_code, status.HTTP_400_BAD_REQUEST)

        mismatch = self.client.post(
            reverse("auth_change_password"),
            {
                "current_password": "StrongPass123!",
                "new_password": "NewStrongPass456!",
                "confirm_password": "DifferentPass789!",
            },
            format="json",
        )
        self.assertEqual(mismatch.status_code, status.HTTP_400_BAD_REQUEST)

        ok_resp = self.client.post(
            reverse("auth_change_password"),
            {
                "current_password": "StrongPass123!",
                "new_password": "NewStrongPass456!",
                "confirm_password": "NewStrongPass456!",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)

        new_login = self._login("admin@example.com", "NewStrongPass456!")
        self.assertEqual(new_login.status_code, status.HTTP_200_OK)
