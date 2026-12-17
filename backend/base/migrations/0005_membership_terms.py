from dateutil.relativedelta import relativedelta
from django.db import migrations, models


def apply_terms(apps, schema_editor):
    Profile = apps.get_model('base', 'UserProfile')
    Payment = apps.get_model('base', 'Payment')
    for profile in Profile.objects.filter(subscription='premium').iterator():
        payments = Payment.objects.filter(user_id=profile.user_id, status='COMPLETED').order_by('updated_at')
        end = None
        for payment in payments:
            start = max(end, payment.updated_at) if end else payment.updated_at
            end = start + relativedelta(months=payment.subscription_months)
            profile.billing_plan = 'yearly' if payment.subscription_months == 12 else 'monthly'
        if end:
            profile.premium_until = end
            profile.save(update_fields=['premium_until', 'billing_plan'])


class Migration(migrations.Migration):
    dependencies = [('base', '0004_logo_generation')]
    operations = [
        migrations.AddField('userprofile', 'premium_until', models.DateTimeField(blank=True, null=True)),
        migrations.AddField('userprofile', 'billing_plan', models.CharField(blank=True, max_length=10)),
        migrations.AddField('userprofile', 'renewal_id', models.CharField(blank=True, max_length=64)),
        migrations.AddField('userprofile', 'renewal_canceled', models.BooleanField(default=False)),
        migrations.RunPython(apply_terms, migrations.RunPython.noop),
    ]
