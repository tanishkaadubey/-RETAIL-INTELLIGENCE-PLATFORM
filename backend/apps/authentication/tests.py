from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.stores.models import Store
from .models import User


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
