from django.db import migrations, models


def convert_period_counts_to_minutes(apps, schema_editor):
    CourseRoutine = apps.get_model("Management", "CourseRoutine")
    routines = CourseRoutine.objects.using(schema_editor.connection.alias)
    for routine in routines.all().iterator():
        routine.duration_minutes *= 40
        routine.save(update_fields=["duration_minutes"])


def convert_minutes_to_period_counts(apps, schema_editor):
    CourseRoutine = apps.get_model("Management", "CourseRoutine")
    routines = CourseRoutine.objects.using(schema_editor.connection.alias)
    for routine in routines.all().iterator():
        routine.duration_minutes = max(1, (routine.duration_minutes + 39) // 40)
        routine.save(update_fields=["duration_minutes"])


class Migration(migrations.Migration):

    dependencies = [
        ("Management", "0023_use_40_minute_periods"),
    ]

    operations = [
        migrations.RenameField(
            model_name="courseroutine",
            old_name="period_count",
            new_name="duration_minutes",
        ),
        migrations.RunPython(
            convert_period_counts_to_minutes,
            convert_minutes_to_period_counts,
        ),
        migrations.AlterField(
            model_name="courseroutine",
            name="duration_minutes",
            field=models.PositiveSmallIntegerField(default=40),
        ),
    ]
