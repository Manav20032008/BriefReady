"""Authentication, strict email validation, JWT, and Google Authenticator (TOTP RFC 6238)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import secrets
import socket
import struct
import time
from typing import Any
from urllib.parse import quote

# Common disposable / throwaway email providers rejected during registration
DISPOSABLE_DOMAINS = frozenset({
    "mailinator.com",
    "tempmail.com",
    "temp-mail.org",
    "10minutemail.com",
    "guerrillamail.com",
    "guerrillamail.info",
    "yopmail.com",
    "throwaway.email",
    "trashmail.com",
    "fakeinbox.com",
    "sharklasers.com",
    "getnada.com",
    "dispostable.com",
    "maildrop.cc",
    "mintemail.com",
    "mytemp.email",
    "emailondeck.com",
})

_EMAIL_RE = re.compile(
    r"^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?@"
    r"(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$"
)


class EmailValidationError(ValueError):
    """Raised when an email fails strict validity checks."""


def validate_email(email: str, *, check_dns: bool = False) -> str:
    """Validate email syntax, domain structure, and reject disposable providers."""
    clean = (email or "").strip().lower()
    if not clean or len(clean) > 160:
        raise EmailValidationError("Please enter a valid email address.")
    if ".." in clean or clean.startswith(".") or "@" not in clean:
        raise EmailValidationError("Email address format is invalid.")
    if not _EMAIL_RE.match(clean):
        raise EmailValidationError("Please enter a valid email address with a real domain (e.g. name@company.com).")

    local, domain = clean.split("@", 1)
    if local.endswith(".") or ".." in local or ".." in domain:
        raise EmailValidationError("Email address contains invalid dot placement.")
    if domain in DISPOSABLE_DOMAINS or any(domain.endswith("." + d) for d in DISPOSABLE_DOMAINS):
        raise EmailValidationError("Disposable or temporary email addresses are not allowed. Please use a valid email ID.")
    if domain in {"localhost", "test.local", "invalid", "example.invalid"} or domain.endswith(".invalid"):
        raise EmailValidationError("Please use a valid deliverable email domain.")

    if check_dns:
        try:
            socket.getaddrinfo(domain, None)
        except socket.gaierror:
            raise EmailValidationError(f"Email domain '{domain}' could not be resolved. Please enter a valid email ID.") from None

    return clean


def hash_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=32)
    return f"scrypt${salt}${base64.urlsafe_b64encode(dk).decode('ascii')}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt, _ = stored.split("$", 2)
        if scheme != "scrypt":
            return False
        expected = hash_password(password, salt)
        return hmac.compare_digest(expected, stored)
    except ValueError:
        return False


def _b64u_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64u_decode(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


def create_token(payload: dict[str, Any], secret: str, ttl_seconds: int = 60 * 60 * 24 * 7) -> str:
    header = _b64u_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    claims = dict(payload)
    claims["exp"] = int(time.time()) + ttl_seconds
    body = _b64u_encode(json.dumps(claims, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header}.{body}".encode("ascii")
    sig = _b64u_encode(hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest())
    return f"{header}.{body}.{sig}"


def decode_token(token: str, secret: str) -> dict[str, Any] | None:
    try:
        header, body, sig = token.split(".")
        signing_input = f"{header}.{body}".encode("ascii")
        expected_sig = _b64u_encode(hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            return None
        claims = json.loads(_b64u_decode(body).decode("utf-8"))
        if not isinstance(claims, dict):
            return None
        if int(claims.get("exp", 0)) < int(time.time()):
            return None
        return claims
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Google Authenticator (TOTP RFC 6238)
# ---------------------------------------------------------------------------
def generate_totp_secret() -> str:
    """Return a 160-bit Base32 secret compatible with Google Authenticator."""
    raw = secrets.token_bytes(20)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def build_otpauth_uri(secret: str, email: str, issuer: str = "BriefReady") -> str:
    label = quote(f"{issuer}:{email}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def compute_totp(secret: str, for_time: int | None = None, step: int = 30, digits: int = 6) -> str:
    clean_secret = re.sub(r"\s+", "", secret.upper())
    pad = "=" * (-len(clean_secret) % 8)
    key = base64.b32decode(clean_secret + pad, casefold=True)
    ts = int(time.time()) if for_time is None else int(for_time)
    counter = ts // step
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10 ** digits)).zfill(digits)


def verify_totp(secret: str, code: str, *, window: int = 1, for_time: int | None = None) -> bool:
    clean_code = re.sub(r"\s+", "", str(code or ""))
    if not clean_code.isdigit() or len(clean_code) != 6:
        return False
    now = int(time.time()) if for_time is None else int(for_time)
    for delta in range(-window, window + 1):
        expected = compute_totp(secret, for_time=now + delta * 30)
        if hmac.compare_digest(expected, clean_code):
            return True
    return False


def generate_backup_codes(count: int = 6) -> list[str]:
    return [f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}" for _ in range(count)]


