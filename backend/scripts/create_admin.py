"""
One-time interactive script to create or reset an Admin's username/password.

Run from the backend/ directory with the venv active:

    python scripts/create_admin.py

Password input uses getpass (hidden, never echoed) and is hashed with bcrypt
before touching the database — it is never printed, logged, or stored in
plain text.
"""

import getpass
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models.credential import UserCredential  # noqa: E402
from app.models.user import User, UserRole, UserStatus  # noqa: E402


def main() -> None:
    email = input("Admin email address: ").strip().lower()
    if not email:
        print("Email is required.")
        return

    username = input("Admin username: ").strip().lower()
    if not username:
        print("Username is required.")
        return

    password = getpass.getpass("Admin password: ")
    if len(password) < 8:
        print("Password must be at least 8 characters.")
        return

    confirm = getpass.getpass("Confirm password: ")
    if password != confirm:
        print("Passwords do not match.")
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).one_or_none()
        if user is None:
            name = input("Admin display name: ").strip() or email
            user = User(email=email, name=name, role=UserRole.admin, status=UserStatus.approved)
            db.add(user)
            db.flush()
            print(f"Created new admin user '{email}'.")
        else:
            user.role = UserRole.admin
            user.status = UserStatus.approved
            print(f"Using existing user '{email}' (now set to admin/approved).")

        existing_username = (
            db.query(UserCredential)
            .filter(UserCredential.username == username, UserCredential.user_id != user.id)
            .one_or_none()
        )
        if existing_username is not None:
            print(f"Username '{username}' is already taken by another admin.")
            db.rollback()
            return

        credential = (
            db.query(UserCredential).filter(UserCredential.user_id == user.id).one_or_none()
        )
        if credential is None:
            credential = UserCredential(user_id=user.id, username=username)
            db.add(credential)
        else:
            credential.username = username

        credential.password_hash = hash_password(password)

        db.commit()
        print(f"Admin credential ready. Sign in at /admin/login with username '{username}'.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
