import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def migrate_conversation_participants(apps, schema_editor):
    Conversation = apps.get_model("Management", "Conversation")

    conversations = Conversation.objects.select_related("student", "teacher")
    for conversation in conversations.iterator():
        participant_ids = (
            conversation.student.user_id,
            conversation.teacher.user_id,
        )
        if participant_ids[0] == participant_ids[1]:
            raise RuntimeError(
                f"Conversation {conversation.pk} has the same user as both participants."
            )
        conversation.user_one_id, conversation.user_two_id = sorted(participant_ids)
        conversation.save(update_fields=["user_one", "user_two"])


class Migration(migrations.Migration):

    dependencies = [
        ("Management", "0018_chatpresence"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="conversation",
            name="unique_student_teacher_conversation",
        ),
        migrations.RemoveIndex(
            model_name="conversation",
            name="Management__student_6badd8_idx",
        ),
        migrations.RemoveIndex(
            model_name="conversation",
            name="Management__teacher_708237_idx",
        ),
        migrations.AddField(
            model_name="conversation",
            name="user_one",
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="chat_conversations_as_user_one",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="conversation",
            name="user_two",
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="chat_conversations_as_user_two",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.RunPython(migrate_conversation_participants),
        migrations.RemoveField(
            model_name="conversation",
            name="student",
        ),
        migrations.RemoveField(
            model_name="conversation",
            name="teacher",
        ),
        migrations.AlterField(
            model_name="conversation",
            name="user_one",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="chat_conversations_as_user_one",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AlterField(
            model_name="conversation",
            name="user_two",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="chat_conversations_as_user_two",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddConstraint(
            model_name="conversation",
            constraint=models.UniqueConstraint(
                fields=("user_one", "user_two"),
                name="unique_user_pair_conversation",
            ),
        ),
        migrations.AddConstraint(
            model_name="conversation",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    user_one_id__lt=models.F("user_two_id"),
                ),
                name="chat_conv_users_ordered",
            ),
        ),
        migrations.AddIndex(
            model_name="conversation",
            index=models.Index(
                fields=["user_one", "-updated_at"],
                name="chat_conv_user_one_updated_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="conversation",
            index=models.Index(
                fields=["user_two", "-updated_at"],
                name="chat_conv_user_two_updated_idx",
            ),
        ),
    ]
