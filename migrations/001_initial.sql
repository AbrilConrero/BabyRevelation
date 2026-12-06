CREATE TABLE IF NOT EXISTS event (
  id TINYINT PRIMARY KEY,
  scheduled_at DATETIME(3) NULL,
  result ENUM('girl','boy') NULL,
  published_at DATETIME(3) NULL,
  CONSTRAINT event_singleton CHECK (id = 1)
);
INSERT IGNORE INTO event (id) VALUES (1);
CREATE TABLE IF NOT EXISTS votes (
  token_hash CHAR(64) PRIMARY KEY,
  choice ENUM('girl','boy') NOT NULL,
  name TEXT NULL,
  comment TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE IF NOT EXISTS admins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(100) UNIQUE NOT NULL,
  password_hash VARCHAR(100) NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  admin_id INT NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  CONSTRAINT sessions_admin_fk FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE,
  INDEX sessions_expiry (expires_at)
);
