<?php
declare(strict_types=1);

if (!defined('RAZI_API')) {
    http_response_code(403);
    exit;
}

const RAZI_MAX_PROJECTS = 100;

function connectMysql(array $config): ?PDO
{
    $host = trim((string)($config['MYSQL_HOST'] ?? ''));
    $user = trim((string)($config['MYSQL_USER'] ?? ''));
    $dbRaw = trim((string)($config['MYSQL_DATABASE'] ?? ''));
    if ($host === '' || $user === '' || $dbRaw === '') {
        return null;
    }
    $dbName = safeDatabaseName($dbRaw);
    $port = (int)($config['MYSQL_PORT'] ?? 3306);
    if ($port <= 0 || $port > 65535) {
        $port = 3306;
    }
    $password = (string)($config['MYSQL_PASSWORD'] ?? '');

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ];

    try {
        // Attempt auto-creating database if user has CREATE DATABASE privilege
        try {
            $bootDsn = "mysql:host={$host};port={$port};charset=utf8mb4";
            $bootPdo = new PDO($bootDsn, $user, $password, $options);
            $bootPdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            $bootPdo = null;
        } catch (Throwable) {
            // Shared hosts commonly pre-create the database; continue directly
        }

        $dsn = "mysql:host={$host};port={$port};dbname={$dbName};charset=utf8mb4";
        $pdo = new PDO($dsn, $user, $password, $options);
        ensureMysqlSchemaPhp($pdo);
        return $pdo;
    } catch (Throwable) {
        return null;
    }
}

function loadSeedProjects(): array
{
    $seedPath = __DIR__ . '/seed.json';
    if (!is_file($seedPath)) {
        return [];
    }
    $raw = @file_get_contents($seedPath);
    if ($raw === false) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function computeProjectMetrics(array $parts, array $customBom): array
{
    $partCount = 0;
    $totalMass = 0.0;
    $totalPrice = 0.0;
    foreach ($parts as $p) {
        if (!is_array($p) || ($p['visible'] ?? true) === false) {
            continue;
        }
        $partCount += 1;
        $totalMass += max(0.0, (float)($p['massG'] ?? 0));
        $totalPrice += max(0.0, (float)($p['unitPriceToman'] ?? 0));
    }
    foreach ($customBom as $c) {
        if (!is_array($c)) {
            continue;
        }
        $qty = max(1, (int)($c['quantity'] ?? 1));
        $totalMass += $qty * max(0.0, (float)($c['unitMassG'] ?? 0));
        $totalPrice += $qty * max(0.0, (float)($c['unitPriceToman'] ?? 0));
    }
    return [
        'partCount' => $partCount,
        'totalMassG' => round($totalMass),
        'estimatedCostToman' => (int)round($totalPrice),
    ];
}

function buildBomRowsPhp(array $parts, array $customBom): array
{
    $groups = [];
    foreach ($parts as $p) {
        if (!is_array($p) || ($p['visible'] ?? true) === false) {
            continue;
        }
        $sku = (string)($p['sku'] ?? '');
        $type = (string)($p['type'] ?? 'custom');
        $material = (string)($p['material'] ?? '');
        $mass = (float)($p['massG'] ?? 0);
        $price = (float)($p['unitPriceToman'] ?? 0);
        $power = (float)($p['powerMa'] ?? 0);
        $name = (string)($p['name'] ?? $type);
        $key = $sku !== ''
            ? "sku:{$sku}|{$material}|{$mass}|{$price}|{$power}"
            : "t:{$type}|{$name}|{$material}|{$mass}|{$price}|{$power}";
        if (!isset($groups[$key])) {
            $groups[$key] = [
                'type' => $type,
                'label' => $name,
                'quantity' => 0,
                'unitMassG' => $mass,
                'unitPriceToman' => $price,
                'unitPowerMa' => $power,
                'notes' => (string)($p['notes'] ?? ''),
            ];
        }
        $groups[$key]['quantity'] += 1;
    }

    $rows = array_values($groups);
    foreach ($customBom as $c) {
        if (!is_array($c)) {
            continue;
        }
        $rows[] = [
            'type' => 'custom_bom',
            'label' => (string)($c['label'] ?? 'قطعه سفارشی'),
            'quantity' => max(1, (int)($c['quantity'] ?? 1)),
            'unitMassG' => max(0.0, (float)($c['unitMassG'] ?? 0)),
            'unitPriceToman' => max(0.0, (float)($c['unitPriceToman'] ?? 0)),
            'unitPowerMa' => max(0.0, (float)($c['powerMa'] ?? 0)),
            'notes' => (string)($c['notes'] ?? ''),
        ];
    }
    return $rows;
}

function saveProjectTransactionPhp(PDO $pdo, array $project): array
{
    $now = gmdate('Y-m-d\TH:i:s.v\Z');
    $project['createdAt'] = !empty($project['createdAt']) ? (string)$project['createdAt'] : $now;
    $project['updatedAt'] = !empty($project['updatedAt']) ? (string)$project['updatedAt'] : $now;

    $metrics = computeProjectMetrics($project['parts'] ?? [], $project['customBom'] ?? []);
    $sceneJson = json_encode([
        'parts' => $project['parts'] ?? [],
        'customBom' => $project['customBom'] ?? [],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO robot_projects (id, name, description, category, scene_data, part_count, total_mass_g, estimated_cost_toman)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               name = VALUES(name),
               description = VALUES(description),
               category = VALUES(category),
               scene_data = VALUES(scene_data),
               part_count = VALUES(part_count),
               total_mass_g = VALUES(total_mass_g),
               estimated_cost_toman = VALUES(estimated_cost_toman)'
        );
        $stmt->execute([
            $project['id'],
            $project['name'],
            $project['description'] ?? '',
            $project['category'] ?? 'custom',
            $sceneJson,
            $metrics['partCount'],
            $metrics['totalMassG'],
            $metrics['estimatedCostToman'],
        ]);

        $del = $pdo->prepare('DELETE FROM robot_bom_items WHERE project_id = ?');
        $del->execute([$project['id']]);

        $bomRows = buildBomRowsPhp($project['parts'] ?? [], $project['customBom'] ?? []);
        $insBom = $pdo->prepare(
            'INSERT INTO robot_bom_items (id, project_id, part_type, label, quantity, unit_mass_g, unit_price_toman, power_ma, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($bomRows as $i => $row) {
            $bomId = substr((string)$project['id'], 0, 56) . '-b-' . ($i + 1);
            $insBom->execute([
                $bomId,
                $project['id'],
                substr((string)$row['type'], 0, 64),
                mb_substr((string)$row['label'], 0, 160, 'UTF-8'),
                (int)$row['quantity'],
                (float)$row['unitMassG'],
                (int)round((float)$row['unitPriceToman']),
                (float)$row['unitPowerMa'],
                mb_substr((string)$row['notes'], 0, 255, 'UTF-8'),
            ]);
        }
        $pdo->commit();
        return $project;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

function ensureMysqlSchemaPhp(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS robot_projects (
            id VARCHAR(64) NOT NULL,
            name VARCHAR(160) NOT NULL,
            description TEXT NULL,
            category VARCHAR(64) NOT NULL DEFAULT 'custom',
            scene_data LONGTEXT NOT NULL,
            part_count INT UNSIGNED NOT NULL DEFAULT 0,
            total_mass_g DOUBLE NOT NULL DEFAULT 0,
            estimated_cost_toman BIGINT UNSIGNED NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            INDEX idx_robot_projects_updated_at (updated_at DESC),
            INDEX idx_robot_projects_category (category)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS robot_bom_items (
            id VARCHAR(64) NOT NULL,
            project_id VARCHAR(64) NOT NULL,
            part_type VARCHAR(64) NOT NULL,
            label VARCHAR(160) NOT NULL,
            quantity INT UNSIGNED NOT NULL DEFAULT 1,
            unit_mass_g DOUBLE NOT NULL DEFAULT 0,
            unit_price_toman BIGINT UNSIGNED NOT NULL DEFAULT 0,
            power_ma DOUBLE NOT NULL DEFAULT 0,
            notes VARCHAR(255) NULL,
            PRIMARY KEY (id),
            INDEX idx_bom_project_id (project_id),
            CONSTRAINT fk_bom_project_php
              FOREIGN KEY (project_id) REFERENCES robot_projects (id)
              ON DELETE CASCADE
              ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS robot_ai_history (
            id VARCHAR(64) NOT NULL,
            project_id VARCHAR(64) NULL,
            user_prompt TEXT NOT NULL,
            blueprint_json LONGTEXT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            INDEX idx_ai_history_project_id (project_id),
            CONSTRAINT fk_ai_history_project_php
              FOREIGN KEY (project_id) REFERENCES robot_projects (id)
              ON DELETE SET NULL
              ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS studio_settings (
            setting_key VARCHAR(64) NOT NULL,
            setting_value TEXT NOT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (setting_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    // Auto-migrate local admin hash if present
    $localAuth = readGuardedJsonFile('auth.dat.php');
    if (is_array($localAuth) && is_string($localAuth['passwordHash'] ?? null) && $localAuth['passwordHash'] !== '') {
        $stmt = $pdo->prepare('INSERT IGNORE INTO studio_settings (setting_key, setting_value) VALUES (?, ?)');
        $stmt->execute(['admin_password_hash', $localAuth['passwordHash']]);
    }

    // Auto-migrate local projects or seed templates when database is empty
    $count = (int)$pdo->query('SELECT COUNT(*) FROM robot_projects')->fetchColumn();
    if ($count === 0) {
        $localProjects = readGuardedJsonFile('projects.dat.php');
        $initial = is_array($localProjects) && count($localProjects) > 0
            ? array_slice($localProjects, 0, RAZI_MAX_PROJECTS)
            : loadSeedProjects();
        foreach ($initial as $proj) {
            if (is_array($proj) && sanitizeId((string)($proj['id'] ?? '')) !== null) {
                saveProjectTransactionPhp($pdo, $proj);
            }
        }
    }
}

function readLocalProjects(): array
{
    $stored = readGuardedJsonFile('projects.dat.php');
    if (is_array($stored) && count($stored) > 0) {
        return $stored;
    }
    $seeded = loadSeedProjects();
    if (count($seeded) > 0) {
        try {
            writeGuardedJsonFile('projects.dat.php', $seeded);
        } catch (Throwable) {
            // Serve read-only seeds even if directory permissions aren't writable yet
        }
    }
    return $seeded;
}

function safeIso(mixed $value): string
{
    if (!is_string($value) || $value === '') {
        return gmdate('Y-m-d\TH:i:s.v\Z');
    }
    $ts = strtotime($value);
    return $ts === false ? gmdate('Y-m-d\TH:i:s.v\Z') : gmdate('Y-m-d\TH:i:s.v\Z', $ts);
}

function projectToSummary(array $p): array
{
    $metrics = computeProjectMetrics($p['parts'] ?? [], $p['customBom'] ?? []);
    return [
        'id' => (string)$p['id'],
        'name' => (string)$p['name'],
        'description' => (string)($p['description'] ?? ''),
        'category' => (string)($p['category'] ?? 'custom'),
        'partCount' => $metrics['partCount'],
        'totalMassG' => $metrics['totalMassG'],
        'estimatedCostToman' => $metrics['estimatedCostToman'],
        'createdAt' => safeIso($p['createdAt'] ?? ''),
        'updatedAt' => safeIso($p['updatedAt'] ?? ''),
    ];
}

function listProjectsPhp(?PDO $pdo): array
{
    if ($pdo instanceof PDO) {
        $rows = $pdo->query(
            'SELECT id, name, description, category, part_count, total_mass_g, estimated_cost_toman, created_at, updated_at
             FROM robot_projects ORDER BY updated_at DESC LIMIT 100'
        )->fetchAll();
        return array_map(static fn($r) => [
            'id' => (string)$r['id'],
            'name' => (string)$r['name'],
            'description' => (string)($r['description'] ?? ''),
            'category' => (string)($r['category'] ?? 'custom'),
            'partCount' => (int)$r['part_count'],
            'totalMassG' => (float)$r['total_mass_g'],
            'estimatedCostToman' => (int)$r['estimated_cost_toman'],
            'createdAt' => safeIso($r['created_at'] ?? ''),
            'updatedAt' => safeIso($r['updated_at'] ?? ''),
        ], $rows);
    }

    $projects = readLocalProjects();
    usort($projects, static fn($a, $b) => strcmp((string)($b['updatedAt'] ?? ''), (string)($a['updatedAt'] ?? '')));
    return array_map('projectToSummary', $projects);
}

function listAllProjectsFullPhp(?PDO $pdo): array
{
    if ($pdo instanceof PDO) {
        $rows = $pdo->query(
            'SELECT id, name, description, category, scene_data, created_at, updated_at
             FROM robot_projects ORDER BY updated_at DESC LIMIT 100'
        )->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $scene = json_decode((string)$r['scene_data'], true);
            $out[] = [
                'id' => (string)$r['id'],
                'name' => (string)$r['name'],
                'description' => (string)($r['description'] ?? ''),
                'category' => (string)($r['category'] ?? 'custom'),
                'parts' => is_array($scene['parts'] ?? null) ? $scene['parts'] : [],
                'customBom' => is_array($scene['customBom'] ?? null) ? $scene['customBom'] : [],
                'createdAt' => safeIso($r['created_at'] ?? ''),
                'updatedAt' => safeIso($r['updated_at'] ?? ''),
            ];
        }
        return $out;
    }
    return readLocalProjects();
}

function getProjectByIdPhp(?PDO $pdo, string $id): ?array
{
    if ($pdo instanceof PDO) {
        $stmt = $pdo->prepare(
            'SELECT id, name, description, category, scene_data, created_at, updated_at
             FROM robot_projects WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        $r = $stmt->fetch();
        if (!$r) {
            return null;
        }
        $scene = json_decode((string)$r['scene_data'], true);
        return [
            'id' => (string)$r['id'],
            'name' => (string)$r['name'],
            'description' => (string)($r['description'] ?? ''),
            'category' => (string)($r['category'] ?? 'custom'),
            'parts' => is_array($scene['parts'] ?? null) ? $scene['parts'] : [],
            'customBom' => is_array($scene['customBom'] ?? null) ? $scene['customBom'] : [],
            'createdAt' => safeIso($r['created_at'] ?? ''),
            'updatedAt' => safeIso($r['updated_at'] ?? ''),
        ];
    }

    foreach (readLocalProjects() as $p) {
        if ((string)($p['id'] ?? '') === $id) {
            return $p;
        }
    }
    return null;
}

function saveProjectPhp(?PDO $pdo, array $project): array
{
    if ($pdo instanceof PDO) {
        return saveProjectTransactionPhp($pdo, $project);
    }

    $projects = readLocalProjects();
    $found = false;
    foreach ($projects as $i => $existing) {
        if ((string)($existing['id'] ?? '') === $project['id']) {
            $projects[$i] = $project;
            $found = true;
            break;
        }
    }
    if (!$found) {
        if (count($projects) >= RAZI_MAX_PROJECTS) {
            sendJson(['error' => 'حداکثر ظرفیت ذخیره‌سازی پروژه‌ها (۱۰۰ پروژه) پر شده است.'], 409);
        }
        array_unshift($projects, $project);
    }
    writeGuardedJsonFile('projects.dat.php', $projects);
    return $project;
}

function deleteProjectPhp(?PDO $pdo, string $id): bool
{
    if ($pdo instanceof PDO) {
        $stmt = $pdo->prepare('DELETE FROM robot_projects WHERE id = ?');
        $stmt->execute([$id]);
        return $stmt->rowCount() > 0;
    }

    $projects = readLocalProjects();
    $next = array_values(array_filter($projects, static fn($p) => (string)($p['id'] ?? '') !== $id));
    if (count($next) === count($projects)) {
        return false;
    }
    writeGuardedJsonFile('projects.dat.php', $next);
    return true;
}

function getClaimedAdminHash(PDO|null $pdo): ?string
{
    if ($pdo instanceof PDO) {
        $stmt = $pdo->prepare('SELECT setting_value FROM studio_settings WHERE setting_key = ? LIMIT 1');
        $stmt->execute(['admin_password_hash']);
        $val = $stmt->fetchColumn();
        return is_string($val) && $val !== '' ? $val : null;
    }
    $local = readGuardedJsonFile('auth.dat.php');
    return is_array($local) && is_string($local['passwordHash'] ?? null) && $local['passwordHash'] !== ''
        ? $local['passwordHash']
        : null;
}

function getAuthStatusPhp(array $config, ?PDO $pdo): array
{
    $envPass = trim((string)($config['STUDIO_ADMIN_PASSWORD'] ?? ''));
    if ($envPass !== '') {
        return ['protectionEnabled' => true, 'source' => 'env'];
    }
    if (getClaimedAdminHash($pdo) !== null) {
        return ['protectionEnabled' => true, 'source' => 'claimed'];
    }
    return ['protectionEnabled' => false, 'source' => 'none'];
}

function verifyAdminPasswordPhp(array $config, ?PDO $pdo, string $password): bool
{
    $envPass = trim((string)($config['STUDIO_ADMIN_PASSWORD'] ?? ''));
    if ($envPass !== '') {
        return hash_equals(hash('sha256', $envPass), hash('sha256', $password));
    }
    $hash = getClaimedAdminHash($pdo);
    return $hash !== null && password_verify($password, $hash);
}

function claimAdminPasswordPhp(array $config, ?PDO $pdo, string $password): bool
{
    if (trim((string)($config['STUDIO_ADMIN_PASSWORD'] ?? '')) !== '') {
        return false;
    }
    $hash = password_hash($password, PASSWORD_DEFAULT);
    if ($pdo instanceof PDO) {
        $stmt = $pdo->prepare('INSERT IGNORE INTO studio_settings (setting_key, setting_value) VALUES (?, ?)');
        $stmt->execute(['admin_password_hash', $hash]);
        return $stmt->rowCount() === 1;
    }
    if (getClaimedAdminHash(null) !== null) {
        return false;
    }
    writeGuardedJsonFile('auth.dat.php', [
        'passwordHash' => $hash,
        'updatedAt' => gmdate('Y-m-d\TH:i:s.v\Z'),
    ]);
    return true;
}
