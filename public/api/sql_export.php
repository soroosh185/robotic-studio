<?php
declare(strict_types=1);

if (!defined('RAZI_API')) {
    http_response_code(403);
    exit;
}

function escapeSqlStringPhp(string $value): string
{
    return strtr($value, [
        '\\' => '\\\\',
        "'" => "\\'",
        '"' => '\\"',
        "\r" => '\\r',
        "\n" => '\\n',
        "\t" => '\\t',
        "\x08" => '\\b',
        "\x1a" => '\\Z',
        "\0" => '',
    ]);
}

function buildMysqlDumpPhp(array $projects, string $databaseName = 'razi_robotic_studio'): string
{
    $safeDb = safeDatabaseName($databaseName);
    $lines = [
        '-- Razi Robotic Studio — MySQL Export',
        '-- Target URL: https://razirobotic.ir/ert',
        '-- Generated at: ' . gmdate('Y-m-d\TH:i:s\Z'),
        'SET NAMES utf8mb4;',
        "CREATE DATABASE IF NOT EXISTS `{$safeDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;",
        "USE `{$safeDb}`;",
        '',
        'CREATE TABLE IF NOT EXISTS `robot_projects` (',
        '  `id` VARCHAR(64) NOT NULL,',
        '  `name` VARCHAR(160) NOT NULL,',
        '  `description` TEXT NULL,',
        "  `category` VARCHAR(64) NOT NULL DEFAULT 'custom',",
        '  `scene_data` LONGTEXT NOT NULL,',
        '  `part_count` INT UNSIGNED NOT NULL DEFAULT 0,',
        '  `total_mass_g` DOUBLE NOT NULL DEFAULT 0,',
        '  `estimated_cost_toman` BIGINT UNSIGNED NOT NULL DEFAULT 0,',
        '  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,',
        '  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
        '  PRIMARY KEY (`id`)',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
        '',
        'CREATE TABLE IF NOT EXISTS `robot_bom_items` (',
        '  `id` VARCHAR(64) NOT NULL,',
        '  `project_id` VARCHAR(64) NOT NULL,',
        '  `part_type` VARCHAR(64) NOT NULL,',
        '  `label` VARCHAR(160) NOT NULL,',
        '  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,',
        '  `unit_mass_g` DOUBLE NOT NULL DEFAULT 0,',
        '  `unit_price_toman` BIGINT UNSIGNED NOT NULL DEFAULT 0,',
        '  `power_ma` DOUBLE NOT NULL DEFAULT 0,',
        '  `notes` VARCHAR(255) NULL,',
        '  PRIMARY KEY (`id`),',
        '  CONSTRAINT `fk_bom_project` FOREIGN KEY (`project_id`) REFERENCES `robot_projects` (`id`) ON DELETE CASCADE',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
        '',
    ];

    foreach ($projects as $project) {
        if (!is_array($project)) {
            continue;
        }
        $safeId = sanitizeId((string)($project['id'] ?? ''));
        if ($safeId === null) {
            continue;
        }
        $parts = is_array($project['parts'] ?? null) ? $project['parts'] : [];
        $customBom = is_array($project['customBom'] ?? null) ? $project['customBom'] : [];
        $metrics = computeProjectMetrics($parts, $customBom);
        $sceneJson = (string)json_encode(['parts' => $parts, 'customBom' => $customBom], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $lines[] = sprintf(
            "INSERT INTO `robot_projects` (`id`, `name`, `description`, `category`, `scene_data`, `part_count`, `total_mass_g`, `estimated_cost_toman`) VALUES ('%s', '%s', '%s', '%s', '%s', %s, %s, %s) ON DUPLICATE KEY UPDATE `name`=VALUES(`name`), `description`=VALUES(`description`), `category`=VALUES(`category`), `scene_data`=VALUES(`scene_data`), `part_count`=VALUES(`part_count`), `total_mass_g`=VALUES(`total_mass_g`), `estimated_cost_toman`=VALUES(`estimated_cost_toman`);",
            escapeSqlStringPhp($safeId),
            escapeSqlStringPhp((string)($project['name'] ?? '')),
            escapeSqlStringPhp((string)($project['description'] ?? '')),
            escapeSqlStringPhp((string)($project['category'] ?? 'custom')),
            escapeSqlStringPhp($sceneJson),
            safeSqlNumber($metrics['partCount'], true),
            safeSqlNumber($metrics['totalMassG']),
            safeSqlNumber($metrics['estimatedCostToman'], true)
        );

        $lines[] = "DELETE FROM `robot_bom_items` WHERE `project_id` = '" . escapeSqlStringPhp($safeId) . "';";
        $bomRows = buildBomRowsPhp($parts, $customBom);
        foreach ($bomRows as $i => $row) {
            $bomId = substr($safeId, 0, 56) . '-b-' . ($i + 1);
            $lines[] = sprintf(
                "INSERT INTO `robot_bom_items` (`id`, `project_id`, `part_type`, `label`, `quantity`, `unit_mass_g`, `unit_price_toman`, `power_ma`, `notes`) VALUES ('%s', '%s', '%s', '%s', %s, %s, %s, %s, '%s');",
                escapeSqlStringPhp($bomId),
                escapeSqlStringPhp($safeId),
                escapeSqlStringPhp((string)($row['type'] ?? 'custom')),
                escapeSqlStringPhp((string)($row['label'] ?? '')),
                safeSqlNumber($row['quantity'] ?? 1, true),
                safeSqlNumber($row['unitMassG'] ?? 0),
                safeSqlNumber($row['unitPriceToman'] ?? 0, true),
                safeSqlNumber($row['unitPowerMa'] ?? 0),
                escapeSqlStringPhp((string)($row['notes'] ?? ''))
            );
        }
        $lines[] = '';
    }

    return implode("\n", $lines);
}
