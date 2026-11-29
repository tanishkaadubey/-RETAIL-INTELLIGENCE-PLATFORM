from decouple import config
from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from apps.authentication.models import User
from apps.stores.models import Store


class Command(BaseCommand):
    """Create 1 Admin and 1 StoreManager per Store using passwords from .env."""

    help = "Seed demo Admin and StoreManager users (reads passwords from .env)."

    def handle(self, *args, **options):
        admin_pw = config("DEMO_ADMIN_PASSWORD", default="")
        manager_pw = config("DEMO_MANAGER_PASSWORD", default="")
        if not admin_pw or not manager_pw:
            raise CommandError(
                "Set DEMO_ADMIN_PASSWORD and DEMO_MANAGER_PASSWORD in .env before running seed_users."
            )

        admin_user, created = User.objects.get_or_create(
            email="admin@retail.local",
            defaults={
                "username": "admin",
                "name": "Platform Admin",
                "role": User.Role.ADMIN,
                "store": None,
            },
        )
        admin_user.role = User.Role.ADMIN
        admin_user.store = None
        admin_user.set_password(admin_pw)
        admin_user.save()
        self.stdout.write(f"{'Created' if created else 'Updated'} Admin: {admin_user.email}")

        for store in Store.objects.order_by("name"):
            slug = slugify(store.name)
            email = f"manager.{slug}@retail.local"
            mgr_user, mgr_created = User.objects.get_or_create(
                email=email,
                defaults={
                    "username": f"manager_{slug}",
                    "name": f"{store.name} Manager",
                    "role": User.Role.STORE_MANAGER,
                    "store": store,
                },
            )
            mgr_user.role = User.Role.STORE_MANAGER
            mgr_user.store = store
            mgr_user.set_password(manager_pw)
            mgr_user.save()
            self.stdout.write(
                f"{'Created' if mgr_created else 'Updated'} StoreManager: {mgr_user.email} ({store.name})"
            )
