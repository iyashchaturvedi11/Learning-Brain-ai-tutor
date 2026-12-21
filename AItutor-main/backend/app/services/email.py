"""
Sends the account-verification OTP email.

Deliverability note: this doesn't just check that an address is
well-formed (that's `EmailStr` in schemas.py, syntax only). Sending a
real SMTP message and having the receiving server accept or reject the
recipient at the RCPT TO stage is the closest a signup form can get to
confirming an address is real without a paid verification API — many
providers (Gmail included, in many configurations) reject unknown
mailboxes synchronously, which surfaces here as SMTPRecipientsRefused and
is turned into a clear "this email looks unreachable" error by the
caller in routers/auth_routes.py. Some providers only bounce
asynchronously after accepting the message, which this can't catch —
there's no fully reliable way to do that without a dedicated verification
service, but this catches a large share of typos/fake addresses like
"abc123@gmail.com" for major providers.
"""
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.config import settings


def send_otp_email(to_email: str, name: str, code: str) -> None:
    subject = "Your TutorAI verification code"
    body = (
        f"Hi {name},\n\n"
        f"Your TutorAI verification code is: {code}\n\n"
        f"This code expires in {settings.OTP_EXPIRE_MINUTES} minutes. "
        f"If you didn't request this, you can safely ignore this email.\n\n"
        f"— TutorAI"
    )

    if not settings.SMTP_HOST:
        # Dev fallback: no SMTP configured, so print the code instead of
        # emailing it, to keep local development unblocked. See the
        # startup warning in config.py.
        print(f"\n[tutorai] DEV MODE — verification code for {to_email}: {code}\n")
        return

    msg = MIMEMultipart()
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain"))

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        # May raise smtplib.SMTPRecipientsRefused if the server rejects
        # `to_email` outright — the caller turns that into a user-facing
        # "invalid or unreachable email" error.
        server.sendmail(msg["From"], [to_email], msg.as_string())
