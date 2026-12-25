-- =====================================================================
-- Razi Robotic Studio — MySQL Schema (utf8mb4_unicode_ci)
-- Target URL: https://razirobotic.ir/ert
-- Import this file via phpMyAdmin or mysql CLI.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `razi_robotic_studio`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `razi_robotic_studio`;

CREATE TABLE IF NOT EXISTS `robot_projects` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'custom',
  `scene_data` LONGTEXT NOT NULL COMMENT 'Full JSON blueprint: parts, transforms, materials, custom BOM prices',
  `part_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_mass_g` DOUBLE NOT NULL DEFAULT 0,
  `estimated_cost_toman` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_robot_projects_updated_at` (`updated_at` DESC),
  INDEX `idx_robot_projects_category` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `robot_bom_items` (
  `id` VARCHAR(64) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `part_type` VARCHAR(64) NOT NULL,
  `label` VARCHAR(160) NOT NULL,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `unit_mass_g` DOUBLE NOT NULL DEFAULT 0,
  `unit_price_toman` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `power_ma` DOUBLE NOT NULL DEFAULT 0,
  `notes` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_bom_project_id` (`project_id`),
  CONSTRAINT `fk_bom_project`
    FOREIGN KEY (`project_id`) REFERENCES `robot_projects` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `robot_ai_history` (
  `id` VARCHAR(64) NOT NULL,
  `project_id` VARCHAR(64) NULL,
  `user_prompt` TEXT NOT NULL,
  `blueprint_json` LONGTEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_ai_history_project_id` (`project_id`),
  CONSTRAINT `fk_ai_history_project`
    FOREIGN KEY (`project_id`) REFERENCES `robot_projects` (`id`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `studio_settings` (
  `setting_key` VARCHAR(64) NOT NULL,
  `setting_value` TEXT NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

