from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from apps.data_ingestion.services import import_sales


class Command(BaseCommand):
    """Validate and bulk-import sales records from a CSV file into PostgreSQL."""

    help = "Seed Store, Product, and Sale records from a CSV file."

    def add_arguments(self, parser):
        parser.add_argument("csv_path", type=str, help="Path to the sales CSV file.")

    def handle(self, *args, **options):
        csv_path = Path(options["csv_path"])
        if not csv_path.is_file():
            raise CommandError(f"CSV file not found: {csv_path}")

        with csv_path.open("r", encoding="utf-8-sig", newline="") as file_obj:
            result = import_sales(file_obj)

        self.stdout.write(
            f"Rows read: {result['rows_read']}, "
            f"Inserted: {result['inserted']}, "
            f"Skipped duplicates: {result['skipped_duplicates']}"
        )

        if result["warnings"]:
            self.stdout.write(self.style.WARNING(f"Warnings ({len(result['warnings'])}):"))
            for warn in result["warnings"]:
                self.stdout.write(
                    self.style.WARNING(f"  line {warn['row']} [{warn['field']}]: {warn['message']}")
                )

        if result["errors"]:
            self.stdout.write(self.style.ERROR(f"Errors ({len(result['errors'])}):"))
            for err in result["errors"][:20]:
                self.stdout.write(
                    self.style.ERROR(f"  line {err['row']} [{err['field']}]: {err['message']}")
                )
            raise CommandError(f"Import aborted with {len(result['errors'])} error(s).")

        self.stdout.write(self.style.SUCCESS("Sales import completed successfully."))
