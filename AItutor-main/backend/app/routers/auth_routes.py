from datetime import datetime, timedelta
from smtplib import SMTPException, SMTPRecipientsRefused

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, EmailOTP
from app.schemas import (
    UserCreate, Token, LoginRequest,
    RegisterResponse, VerifyEmailRequest, ResendOtpRequest, MessageResponse,
)
from app.auth import hash_password, verify_password, create_access_token, generate_otp_code, hash_otp, verify_otp_code
from app.config import settings
from app.services.email import send_otp_email

router = APIRouter(prefix="/auth", tags=["auth"])


def _issue_otp(db: Session, user: User) -> None:
    """Create a fresh OTP row and email it. May raise smtplib exceptions —
    callers decide how to react (e.g. roll back a brand-new signup vs. just
    surface an error for a resend)."""
    code = generate_otp_code(settings.OTP_LENGTH)
    otp = EmailOTP(
        user_id=user.id,
        code_hash=hash_otp(code),
        expires_at=datetime.utcnow() + timedelta(minutes=settings.OTP_EXPIRE_MINUTES),
    )
    db.add(otp)
    db.commit()
    send_otp_email(user.email, user.name, code)  # may raise


def _latest_otp(db: Session, user_id: int):
    return (
        db.query(EmailOTP)
        .filter(EmailOTP.user_id == user_id)
        .order_by(EmailOTP.created_at.desc())
        .first()
    )


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing and existing.is_verified:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    is_new_user = existing is None
    if is_new_user:
        user = User(
            name=payload.name,
            email=payload.email,
            hashed_password=hash_password(payload.password),
            role=payload.role,
            is_verified=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        # An unverified leftover from an earlier, abandoned signup attempt —
        # resend a fresh code rather than blocking re-registration.
        user = existing

    try:
        _issue_otp(db, user)
    except SMTPRecipientsRefused:
        if is_new_user:
            # Don't leave a dead, unusable account behind for an address
            # the mail server itself just rejected.
            db.delete(user)
            db.commit()
        raise HTTPException(
            status_code=400,
            detail="This email address appears to be invalid or unreachable. Please check for typos and try again.",
        )
    except SMTPException as exc:
        if is_new_user:
            db.delete(user)
            db.commit()
        raise HTTPException(status_code=502, detail=f"Couldn't send the verification email right now: {exc}")

    return RegisterResponse(
        message="Account created. Check your email for a 6-digit verification code.",
        email=user.email,
    )


@router.post("/verify-email", response_model=Token)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        raise HTTPException(status_code=404, detail="No account found for this email")
    if user.is_verified:
        raise HTTPException(status_code=400, detail="This email is already verified — try signing in")

    otp = _latest_otp(db, user.id)
    if not otp:
        raise HTTPException(status_code=400, detail="No verification code found. Request a new one.")
    if otp.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="This code has expired. Request a new one.")
    if otp.attempts >= 5:
        raise HTTPException(status_code=429, detail="Too many incorrect attempts. Request a new code.")

    if not verify_otp_code(payload.code, otp.code_hash):
        otp.attempts += 1
        db.commit()
        remaining = 5 - otp.attempts
        raise HTTPException(status_code=400, detail=f"Incorrect code. {remaining} attempt(s) left.")

    user.is_verified = True
    db.delete(otp)
    db.commit()

    # Verifying logs the user straight in — no need to make them submit the
    # login form again right after proving they own the email.
    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return Token(access_token=token, user=user)


@router.post("/resend-otp", response_model=MessageResponse)
def resend_otp(payload: ResendOtpRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        raise HTTPException(status_code=404, detail="No account found for this email")
    if user.is_verified:
        raise HTTPException(status_code=400, detail="This email is already verified — try signing in")

    latest = _latest_otp(db, user.id)
    if latest:
        elapsed = (datetime.utcnow() - latest.created_at).total_seconds()
        if elapsed < settings.OTP_RESEND_COOLDOWN_SECONDS:
            wait = int(settings.OTP_RESEND_COOLDOWN_SECONDS - elapsed)
            raise HTTPException(status_code=429, detail=f"Please wait {wait}s before requesting another code.")

    try:
        _issue_otp(db, user)
    except SMTPRecipientsRefused:
        raise HTTPException(
            status_code=400,
            detail="This email address appears to be invalid or unreachable.",
        )
    except SMTPException as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't send the verification email right now: {exc}")

    return MessageResponse(message="A new verification code has been sent.")


@router.post("/login", response_model=Token)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password")

    if not user.is_verified:
        raise HTTPException(
            status_code=403,
            detail="Please verify your email before signing in. Check your inbox for the code, or request a new one.",
        )

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return Token(access_token=token, user=user)
