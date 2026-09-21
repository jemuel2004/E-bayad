-- E-Bayad database schema (current, matches Alembic migrations 0001-0010)
-- Import this file via phpMyAdmin (Import tab -> choose file -> Go)
-- or: mysql -u root < ebayad_schema.sql
--
-- IMPORTANT: keep this file in sync with backend/alembic/versions/.
-- If you add a new migration, regenerate this file too (see README) —
-- otherwise a fresh import will leave the database on an older schema
-- version than the application code expects, which causes 500 errors
-- like "Unknown column ... in 'field list'" on login.

CREATE DATABASE IF NOT EXISTS ebayad CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ebayad;

CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL,
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

CREATE TABLE users (
    id INTEGER NOT NULL AUTO_INCREMENT,
    google_id VARCHAR(64),
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    avatar_url VARCHAR(512),
    `role` ENUM('admin','visitor','client') NOT NULL DEFAULT 'visitor',
    status ENUM('pending','approved','rejected','deactivated') NOT NULL DEFAULT 'pending',
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (google_id),
    UNIQUE (email)
);

CREATE INDEX ix_users_google_id ON users (google_id);

CREATE INDEX ix_users_email ON users (email);

CREATE TABLE user_credentials (
    id INTEGER NOT NULL AUTO_INCREMENT,
    user_id INTEGER NOT NULL,
    username VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    must_change_password BOOL NOT NULL DEFAULT false,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until DATETIME,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (user_id),
    UNIQUE (username),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_user_credentials_user_id ON user_credentials (user_id);

CREATE INDEX ix_user_credentials_username ON user_credentials (username);

CREATE TABLE rooms (
    id INTEGER NOT NULL AUTO_INCREMENT,
    room_number VARCHAR(20) NOT NULL,
    type VARCHAR(100) NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    capacity INTEGER NOT NULL DEFAULT '1',
    status ENUM('available','occupied','maintenance','archived') NOT NULL DEFAULT 'available',
    description TEXT,
    amenities JSON,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (room_number)
);

CREATE INDEX ix_rooms_room_number ON rooms (room_number);

CREATE TABLE room_images (
    id INTEGER NOT NULL AUTO_INCREMENT,
    room_id INTEGER NOT NULL,
    file_path VARCHAR(512) NOT NULL,
    is_primary BOOL NOT NULL DEFAULT false,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    FOREIGN KEY(room_id) REFERENCES rooms (id) ON DELETE CASCADE
);

CREATE INDEX ix_room_images_room_id ON room_images (room_id);

CREATE TABLE reservations (
    id INTEGER NOT NULL AUTO_INCREMENT,
    user_id INTEGER NOT NULL,
    room_id INTEGER,
    status ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
    move_in_date DATE,
    notes TEXT,
    rejection_reason TEXT,
    reviewed_by INTEGER,
    reviewed_at DATETIME,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(room_id) REFERENCES rooms (id) ON DELETE RESTRICT,
    FOREIGN KEY(reviewed_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_reservations_user_id ON reservations (user_id);

CREATE INDEX ix_reservations_room_id ON reservations (room_id);

CREATE INDEX ix_reservations_is_archived ON reservations (is_archived);

CREATE TABLE reservation_payments (
    id INTEGER NOT NULL AUTO_INCREMENT,
    reservation_id INTEGER NOT NULL,
    amount NUMERIC(10, 2) NOT NULL,
    method TEXT,
    reference_number TEXT,
    proof_image_url TEXT NOT NULL,
    status ENUM('submitted','verified','rejected','failed','reversed') NOT NULL DEFAULT 'submitted',
    verified_by INTEGER,
    verified_at DATETIME,
    proof_rejection_reason TEXT,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (reservation_id),
    FOREIGN KEY(reservation_id) REFERENCES reservations (id) ON DELETE CASCADE,
    FOREIGN KEY(verified_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_reservation_payments_reservation_id ON reservation_payments (reservation_id);
CREATE INDEX ix_reservation_payments_reference_number ON reservation_payments (reference_number);
CREATE INDEX ix_reservation_payments_status ON reservation_payments (status);

CREATE TABLE client_profiles (
    id INTEGER NOT NULL AUTO_INCREMENT,
    user_id INTEGER NOT NULL,
    approved_reservation_id INTEGER,
    phone_number VARCHAR(30),
    assigned_room_id INTEGER,
    rental_start_date DATE,
    monthly_rent NUMERIC(10, 2),
    created_by_admin_id INTEGER,
    move_out_date DATE,
    removal_reason TEXT,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (user_id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY(approved_reservation_id) REFERENCES reservations (id) ON DELETE SET NULL,
    FOREIGN KEY(assigned_room_id) REFERENCES rooms (id) ON DELETE SET NULL,
    FOREIGN KEY(created_by_admin_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_client_profiles_user_id ON client_profiles (user_id);

CREATE TABLE billing_records (
    id INTEGER NOT NULL AUTO_INCREMENT,
    client_profile_id INTEGER NOT NULL,
    room_id INTEGER,
    billing_month INTEGER NOT NULL,
    billing_year INTEGER NOT NULL,
    amount_due NUMERIC(10, 2) NOT NULL,
    due_date DATE NOT NULL,
    status ENUM('unpaid','partially_paid','paid','overdue') NOT NULL DEFAULT 'unpaid',
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (client_profile_id, billing_month, billing_year),
    FOREIGN KEY(client_profile_id) REFERENCES client_profiles (id) ON DELETE CASCADE,
    FOREIGN KEY(room_id) REFERENCES rooms (id) ON DELETE SET NULL
);

CREATE INDEX ix_billing_records_client_profile_id ON billing_records (client_profile_id);
CREATE INDEX ix_billing_records_due_date ON billing_records (due_date);
CREATE INDEX ix_billing_records_status ON billing_records (status);
CREATE INDEX ix_billing_month_year ON billing_records (billing_month, billing_year);

CREATE TABLE payment_transactions (
    id INTEGER NOT NULL AUTO_INCREMENT,
    billing_record_id INTEGER NOT NULL,
    amount NUMERIC(10, 2) NOT NULL,
    payment_date DATE NOT NULL,
    method VARCHAR(50),
    reference_number VARCHAR(100),
    note TEXT,
    recorded_by_user_id INTEGER NOT NULL,
    is_reversed BOOL NOT NULL DEFAULT false,
    reversed_at DATETIME,
    reversed_by_user_id INTEGER,
    reversal_reason TEXT,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    UNIQUE (reference_number),
    FOREIGN KEY(billing_record_id) REFERENCES billing_records (id) ON DELETE RESTRICT,
    FOREIGN KEY(recorded_by_user_id) REFERENCES users (id) ON DELETE RESTRICT,
    FOREIGN KEY(reversed_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_payment_transactions_billing_record_id ON payment_transactions (billing_record_id);
CREATE INDEX ix_payment_transactions_reference_number ON payment_transactions (reference_number);
CREATE INDEX ix_payment_transactions_is_reversed ON payment_transactions (is_reversed);

CREATE TABLE notifications (
    id INTEGER NOT NULL AUTO_INCREMENT,
    user_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'info',
    is_read BOOL NOT NULL DEFAULT false,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_notifications_user_id ON notifications (user_id);

CREATE TABLE audit_logs (
    id INTEGER NOT NULL AUTO_INCREMENT,
    user_id INTEGER,
    action VARCHAR(100) NOT NULL,
    entity VARCHAR(100) NOT NULL,
    entity_id INTEGER,
    ip_address VARCHAR(45),
    metadata JSON,
    created_at DATETIME DEFAULT now(),
    updated_at DATETIME DEFAULT now(),
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_audit_logs_user_id ON audit_logs (user_id);

INSERT INTO alembic_version (version_num) VALUES ('0010');

-- ============================================================
-- Seed: default Admin account
-- Username: admin
-- Password: ChangeMe123!
--
-- CHANGE THIS IMMEDIATELY after import by running, from backend/:
--   python scripts/create_admin.py
-- That script hashes a new password locally and overwrites this row
-- without ever exposing the plaintext password anywhere else.
-- ============================================================

INSERT INTO users (email, name, `role`, status, created_at, updated_at)
VALUES ('admin@ebayad.local', 'Administrator', 'admin', 'approved', NOW(), NOW());

INSERT INTO user_credentials (user_id, username, password_hash, created_at, updated_at)
VALUES (
    (SELECT id FROM users WHERE email = 'admin@ebayad.local'),
    'admin',
    '$2b$12$pwtWgrGVdApsc6YZaPkKw.ocwPd3C7OM91eqvpWP9Jz0dV/i.40i6',
    NOW(),
    NOW()
);
