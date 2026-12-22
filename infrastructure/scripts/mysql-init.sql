-- MariaDB initialization for PensionSetu (safe idempotent defaults)
CREATE DATABASE IF NOT EXISTS `pensionsetu` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON `pensionsetu`.* TO 'pensionsetu_user'@'%';
FLUSH PRIVILEGES;
