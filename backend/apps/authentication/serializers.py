import re
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.stores.models import Store
from .models import User, UserAuditLog

MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_IMAGE_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
}


def record_user_audit(actor, target_user, action: str, details: dict | None = None):
    """Persist a non-sensitive audit entry for administrative user changes."""
    UserAuditLog.objects.create(
        actor=actor if actor and getattr(actor, "is_authenticated", False) else None,
        target_user=target_user,
        action=action,
        details=details or {},
    )


def ensure_not_last_active_admin(target_user: User, next_role: str, next_is_active: bool):
    """Prevent demoting or deactivating the last active Admin account."""
    currently_active_admin = (
        target_user.role == User.Role.ADMIN and target_user.is_active
    )
    will_remain_active_admin = (
        next_role == User.Role.ADMIN and bool(next_is_active)
    )
    if currently_active_admin and not will_remain_active_admin:
        other_active_admins = (
            User.objects.select_for_update()
            .filter(role=User.Role.ADMIN, is_active=True)
            .exclude(pk=target_user.pk)
            .count()
        )
        if other_active_admins == 0:
            raise serializers.ValidationError(
                {"detail": "Cannot demote or deactivate the last active Admin account."}
            )


def _generate_unique_username(email: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9_.-]", "_", email.split("@")[0])[:120] or "user"
    candidate = base
    suffix = 1
    while User.objects.filter(username=candidate).exists():
        candidate = f"{base}_{suffix}"
        suffix += 1
    return candidate


class UserSerializer(serializers.ModelSerializer):
    """Serialize user profile, role, store assignment, and account status."""

    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True, default=None)
    profile_picture = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "username",
            "name",
            "role",
            "store_id",
            "store_name",
            "profile_picture",
            "is_active",
            "created_at",
        )
        read_only_fields = fields

    def get_profile_picture(self, obj):
        if not obj.profile_picture:
            return None
        request = self.context.get("request")
        url = obj.profile_picture.url
        return request.build_absolute_uri(url) if request else url


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Validate self-service profile updates.

    Store Managers can only update name and profile_picture.
    Admins can additionally update their own email and role (with last-Admin protection).
    """

    email = serializers.EmailField(required=False)
    role = serializers.ChoiceField(choices=User.Role.choices, required=False)
    store_id = serializers.IntegerField(required=False, allow_null=True)
    remove_profile_picture = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )

    class Meta:
        model = User
        fields = (
            "name",
            "email",
            "role",
            "store_id",
            "profile_picture",
            "remove_profile_picture",
        )

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Display name cannot be empty.")
        if len(cleaned) > 255:
            raise serializers.ValidationError("Display name cannot exceed 255 characters.")
        return cleaned

    def validate_email(self, value):
        cleaned = (value or "").strip().lower()
        if not cleaned:
            raise serializers.ValidationError("Email address cannot be empty.")
        if User.objects.filter(email__iexact=cleaned).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError("A user with this email address already exists.")
        return cleaned

    def validate_profile_picture(self, value):
        if value is None:
            return value
        if value.size > MAX_PROFILE_IMAGE_SIZE_BYTES:
            raise serializers.ValidationError(
                "Profile picture size cannot exceed 5 MB."
            )
        content_type = getattr(value, "content_type", None)
        if content_type and content_type.lower() not in ALLOWED_IMAGE_CONTENT_TYPES:
            raise serializers.ValidationError(
                "Unsupported image format. Please upload a JPEG, PNG, WebP, or GIF image."
            )
        return value

    def validate(self, attrs):
        next_role = attrs.get("role", self.instance.role)
        if "store_id" in attrs:
            store_id = attrs["store_id"]
            if next_role == User.Role.STORE_MANAGER:
                if store_id is None:
                    raise serializers.ValidationError(
                        {"store_id": ["Store Manager accounts must have an assigned store."]}
                    )
                if not Store.objects.filter(id=store_id).exists():
                    raise serializers.ValidationError(
                        {"store_id": ["Selected store does not exist."]}
                    )
        elif next_role == User.Role.STORE_MANAGER and not self.instance.store_id:
            raise serializers.ValidationError(
                {"store_id": ["Please assign a valid store when switching role to StoreManager."]}
            )
        return attrs

    def update(self, instance, validated_data):
        remove_picture = validated_data.pop("remove_profile_picture", False)
        new_picture = validated_data.get("profile_picture")
        old_picture = instance.profile_picture if instance.profile_picture else None

        next_role = validated_data.get("role", instance.role)
        changed_fields = {}

        with transaction.atomic():
            ensure_not_last_active_admin(instance, next_role, instance.is_active)

            if "name" in validated_data and validated_data["name"] != instance.name:
                changed_fields["name"] = validated_data["name"]
                instance.name = validated_data["name"]

            if "email" in validated_data and validated_data["email"] != instance.email:
                changed_fields["email"] = {
                    "from": instance.email,
                    "to": validated_data["email"],
                }
                instance.email = validated_data["email"]

            if "role" in validated_data and validated_data["role"] != instance.role:
                changed_fields["role"] = {
                    "from": instance.role,
                    "to": validated_data["role"],
                }
                instance.role = validated_data["role"]
                if instance.role == User.Role.ADMIN:
                    instance.store = None

            if "store_id" in validated_data:
                store_id = validated_data["store_id"]
                if instance.role == User.Role.ADMIN:
                    instance.store = None
                elif store_id != instance.store_id:
                    instance.store = Store.objects.get(id=store_id)
                    changed_fields["store_id"] = store_id

            if remove_picture and not new_picture:
                if old_picture:
                    old_picture.delete(save=False)
                instance.profile_picture = None
                changed_fields["profile_picture"] = "removed"
            elif new_picture is not None:
                if old_picture:
                    old_picture.delete(save=False)
                instance.profile_picture = new_picture
                changed_fields["profile_picture"] = "updated"

            instance.save()

            if changed_fields:
                record_user_audit(
                    actor=instance,
                    target_user=instance,
                    action="SELF_PROFILE_UPDATED",
                    details=changed_fields,
                )

        return instance


class AdminUserCreateSerializer(serializers.Serializer):
    """Validate Admin creation of a new user account."""

    name = serializers.CharField(max_length=255, required=True)
    email = serializers.EmailField(required=True)
    role = serializers.ChoiceField(choices=User.Role.choices, required=True)
    store_id = serializers.IntegerField(required=False, allow_null=True)
    is_active = serializers.BooleanField(required=False, default=True)
    password = serializers.CharField(write_only=True, required=True)

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Display name is required.")
        return cleaned

    def validate_email(self, value):
        cleaned = (value or "").strip().lower()
        if not cleaned:
            raise serializers.ValidationError("Email address is required.")
        if User.objects.filter(email__iexact=cleaned).exists():
            raise serializers.ValidationError("A user with this email address already exists.")
        return cleaned

    def validate_password(self, value):
        validate_password(value)
        return value

    def validate(self, attrs):
        role = attrs["role"]
        store_id = attrs.get("store_id")
        if role == User.Role.STORE_MANAGER:
            if store_id is None:
                raise serializers.ValidationError(
                    {"store_id": ["Store Manager accounts must have an assigned store."]}
                )
            if not Store.objects.filter(id=store_id).exists():
                raise serializers.ValidationError(
                    {"store_id": ["Selected store does not exist."]}
                )
        return attrs

    def create(self, validated_data):
        actor = self.context["request"].user
        role = validated_data["role"]
        store = None
        if role == User.Role.STORE_MANAGER and validated_data.get("store_id") is not None:
            store = Store.objects.get(id=validated_data["store_id"])

        with transaction.atomic():
            user = User.objects.create_user(
                username=_generate_unique_username(validated_data["email"]),
                email=validated_data["email"],
                password=validated_data["password"],
                name=validated_data["name"],
                role=role,
                store=store,
                is_active=validated_data.get("is_active", True),
            )
            record_user_audit(
                actor=actor,
                target_user=user,
                action="USER_CREATED",
                details={
                    "email": user.email,
                    "role": user.role,
                    "store_id": user.store_id,
                    "is_active": user.is_active,
                },
            )
        return user


class AdminUserUpdateSerializer(serializers.Serializer):
    """Validate Admin updates to an existing user account."""

    name = serializers.CharField(max_length=255, required=False)
    email = serializers.EmailField(required=False)
    role = serializers.ChoiceField(choices=User.Role.choices, required=False)
    store_id = serializers.IntegerField(required=False, allow_null=True)
    is_active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Display name cannot be empty.")
        return cleaned

    def validate_email(self, value):
        cleaned = (value or "").strip().lower()
        if not cleaned:
            raise serializers.ValidationError("Email address cannot be empty.")
        if User.objects.filter(email__iexact=cleaned).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError("A user with this email address already exists.")
        return cleaned

    def validate(self, attrs):
        next_role = attrs.get("role", self.instance.role)
        next_store_id = attrs["store_id"] if "store_id" in attrs else self.instance.store_id

        if next_role == User.Role.STORE_MANAGER:
            if next_store_id is None:
                raise serializers.ValidationError(
                    {"store_id": ["Store Manager accounts must have an assigned store."]}
                )
            if not Store.objects.filter(id=next_store_id).exists():
                raise serializers.ValidationError(
                    {"store_id": ["Selected store does not exist."]}
                )
        return attrs

    def update(self, instance, validated_data):
        actor = self.context["request"].user
        next_role = validated_data.get("role", instance.role)
        next_is_active = validated_data.get("is_active", instance.is_active)

        with transaction.atomic():
            ensure_not_last_active_admin(instance, next_role, next_is_active)

            changes = {}
            if "name" in validated_data and validated_data["name"] != instance.name:
                changes["name"] = validated_data["name"]
                instance.name = validated_data["name"]

            if "email" in validated_data and validated_data["email"] != instance.email:
                changes["email"] = {"from": instance.email, "to": validated_data["email"]}
                instance.email = validated_data["email"]

            if "role" in validated_data and validated_data["role"] != instance.role:
                changes["role"] = {"from": instance.role, "to": validated_data["role"]}
                instance.role = validated_data["role"]

            if instance.role == User.Role.ADMIN:
                if instance.store_id is not None:
                    changes["store_id"] = {"from": instance.store_id, "to": None}
                    instance.store = None
            elif "store_id" in validated_data:
                new_store_id = validated_data["store_id"]
                if new_store_id != instance.store_id:
                    changes["store_id"] = {"from": instance.store_id, "to": new_store_id}
                    instance.store = Store.objects.get(id=new_store_id)

            status_action = None
            if "is_active" in validated_data and validated_data["is_active"] != instance.is_active:
                changes["is_active"] = {
                    "from": instance.is_active,
                    "to": validated_data["is_active"],
                }
                instance.is_active = validated_data["is_active"]
                status_action = "USER_ACTIVATED" if instance.is_active else "USER_DEACTIVATED"

            instance.save()

            if changes:
                record_user_audit(
                    actor=actor,
                    target_user=instance,
                    action=status_action or "USER_UPDATED",
                    details=changes,
                )

        return instance


class AdminResetPasswordSerializer(serializers.Serializer):
    """Validate Admin password reset for a target user."""

    new_password = serializers.CharField(write_only=True, required=True)
    confirm_password = serializers.CharField(write_only=True, required=True)

    def validate(self, attrs):
        target_user = self.context["target_user"]
        new_password = attrs.get("new_password")
        confirm_password = attrs.get("confirm_password")

        if new_password != confirm_password:
            raise serializers.ValidationError(
                {"confirm_password": ["New password and confirmation do not match."]}
            )

        validate_password(new_password, user=target_user)
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    """Validate authenticated user's password change request."""

    current_password = serializers.CharField(write_only=True, required=True)
    new_password = serializers.CharField(write_only=True, required=True)
    confirm_password = serializers.CharField(write_only=True, required=True)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate(self, attrs):
        user = self.context["request"].user
        current_password = attrs.get("current_password")
        new_password = attrs.get("new_password")
        confirm_password = attrs.get("confirm_password")

        if new_password != confirm_password:
            raise serializers.ValidationError(
                {"confirm_password": ["New password and confirmation do not match."]}
            )

        if current_password == new_password:
            raise serializers.ValidationError(
                {"new_password": ["New password must be different from your current password."]}
            )

        validate_password(new_password, user=user)
        return attrs


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Issue JWT tokens with role/store claims and include user details in login response."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["store_id"] = user.store_id
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user, context=self.context).data
        return data
