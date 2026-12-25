<?php
declare(strict_types=1);

if (!defined('RAZI_API')) {
    http_response_code(403);
    exit;
}

const RAZI_DATA_DIR = __DIR__ . '/data';
const RAZI_GUARD_PREFIX = "<?php exit; ?>\n";
const RAZI_SESSION_TTL = 43200; // 12 hours

function sendSecurityHeaders(string $contentType = 'application/json; charset=utf-8'): void
{
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    header('Cross-Origin-Resource-Policy: same-origin');
    header('Cache-Control: no-store');
    header('Content-Type: ' . $contentType);
}

function sendJson(array $payload, int $status = 200): never
{
    http_response_code($status);
    sendSecurityHeaders('application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonBody(int $maxBytes = 2097152): array
{
    $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLength > $maxBytes) {
        sendJson(['error' => 'حجم داده‌های ارسالی بیش از حد مجاز است (حداکثر ۲ مگابایت).'], 413);
    }
    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($raw === false) {
        sendJson(['error' => 'خطا در خواندن درخواست.'], 400);
    }
    if (strlen($raw) > $maxBytes) {
        sendJson(['error' => 'حجم داده‌های ارسالی بیش از حد مجاز است (حداکثر ۲ مگابایت).'], 413);
    }
    if (trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded) && json_last_error() !== JSON_ERROR_NONE) {
        sendJson(['error' => 'ساختار JSON ارسالی نامعتبر است.'], 400);
    }
    return is_array($decoded) ? $decoded : [];
}

function sanitizeId(string $raw): ?string
{
    return preg_match('/^[a-zA-Z0-9_-]{1,64}$/', $raw) === 1 ? $raw : null;
}

function safeDatabaseName(string $raw): string
{
    $clean = substr(preg_replace('/[^a-zA-Z0-9_]/', '', $raw) ?? '', 0, 64);
    return $clean !== '' ? $clean : 'razi_robotic_studio';
}

function safeSqlNumber(mixed $value, bool $integer = false): string
{
    if (!is_numeric($value)) {
        return '0';
    }
    $num = (float)$value;
    if (!is_finite($num)) {
        return '0';
    }
    $clamped = max(0.0, $num);
    if ($integer) {
        return (string)(int)round($clamped);
    }
    $formatted = rtrim(rtrim(number_format($clamped, 4, '.', ''), '0'), '.');
    return $formatted === '' ? '0' : $formatted;
}

function readGuardedJsonFile(string $filename): mixed
{
    $path = RAZI_DATA_DIR . '/' . $filename;
    if (!is_file($path)) {
        return null;
    }
    $raw = @file_get_contents($path);
    if ($raw === false) {
        return null;
    }
    if (str_starts_with($raw, RAZI_GUARD_PREFIX)) {
        $raw = substr($raw, strlen(RAZI_GUARD_PREFIX));
    }
    $decoded = json_decode($raw, true);
    return json_last_error() === JSON_ERROR_NONE ? $decoded : null;
}

function writeGuardedJsonFile(string $filename, mixed $data): void
{
    if (!is_dir(RAZI_DATA_DIR)) {
        @mkdir(RAZI_DATA_DIR, 0750, true);
    }
    $target = RAZI_DATA_DIR . '/' . $filename;
    $tmp = $target . '.' . getmypid() . '.' . bin2hex(random_bytes(4)) . '.tmp';
    $encoded = RAZI_GUARD_PREFIX . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (@file_put_contents($tmp, $encoded, LOCK_EX) === false) {
        throw new RuntimeException('خطا در نوشتن فایل محلی سرور.');
    }
    @chmod($tmp, 0600);
    if (!@rename($tmp, $target)) {
        @unlink($tmp);
        throw new RuntimeException('خطا در به‌روزرسانی فایل محلی سرور.');
    }
}

function base64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string
{
    $remainder = strlen($data) % 4;
    if ($remainder !== 0) {
        $data .= str_repeat('=', 4 - $remainder);
    }
    $decoded = base64_decode(strtr($data, '-_', '+/'), true);
    return $decoded === false ? '' : $decoded;
}

function getSessionSecret(array $config, ?PDO $pdo): string
{
    $configured = trim((string)($config['SESSION_SECRET'] ?? ''));
    if (strlen($configured) >= 16) {
        return $configured;
    }

    if ($pdo instanceof PDO) {
        try {
            $stmt = $pdo->prepare('SELECT setting_value FROM studio_settings WHERE setting_key = ? LIMIT 1');
            $stmt->execute(['session_secret']);
            $existing = $stmt->fetchColumn();
            if (is_string($existing) && strlen($existing) >= 32) {
                return $existing;
            }
            $generated = bin2hex(random_bytes(32));
            $insert = $pdo->prepare('INSERT IGNORE INTO studio_settings (setting_key, setting_value) VALUES (?, ?)');
            $insert->execute(['session_secret', $generated]);
            $stmt->execute(['session_secret']);
            $final = $stmt->fetchColumn();
            if (is_string($final) && strlen($final) >= 32) {
                return $final;
            }
            return $generated;
        } catch (Throwable) {
            // Fall through to guarded file secret
        }
    }

    $stored = readGuardedJsonFile('secret.dat.php');
    if (is_array($stored) && is_string($stored['secret'] ?? null) && strlen($stored['secret']) >= 32) {
        return $stored['secret'];
    }
    $generated = bin2hex(random_bytes(32));
    writeGuardedJsonFile('secret.dat.php', ['secret' => $generated]);
    return $generated;
}

function createSessionToken(string $secret, string $role = 'admin'): string
{
    $now = time();
    $payload = base64UrlEncode(json_encode([
        'role' => $role,
        'iat' => $now,
        'exp' => $now + RAZI_SESSION_TTL,
        'nonce' => bin2hex(random_bytes(8)),
    ], JSON_UNESCAPED_SLASHES));
    $sig = base64UrlEncode(hash_hmac('sha256', $payload, $secret, true));
    return $payload . '.' . $sig;
}

function verifySessionToken(?string $token, string $secret): bool
{
    if ($token === null || $token === '') {
        return false;
    }
    $parts = explode('.', $token);
    if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
        return false;
    }
    [$payload, $sig] = $parts;
    $expected = base64UrlEncode(hash_hmac('sha256', $payload, $secret, true));
    if (!hash_equals($expected, $sig)) {
        return false;
    }
    $decoded = json_decode(base64UrlDecode($payload), true);
    if (!is_array($decoded) || !isset($decoded['exp']) || !is_numeric($decoded['exp'])) {
        return false;
    }
    return ((int)$decoded['exp']) > time();
}

function getBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === 'authorization') {
                    $header = (string)$v;
                    break;
                }
            }
        }
    }
    if (preg_match('/^Bearer\s+([^\s]+)$/i', trim($header), $matches) === 1) {
        return $matches[1];
    }
    return null;
}

function isAllowedOrigin(array $config): bool
{
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin === '') {
        return true;
    }
    if ($origin === 'null') {
        return false;
    }
    $parsedOrigin = parse_url($origin);
    if (!is_array($parsedOrigin)) {
        return false;
    }
    $scheme = strtolower((string)($parsedOrigin['scheme'] ?? ''));
    if ($scheme !== 'http' && $scheme !== 'https') {
        return false;
    }
    $originHost = strtolower((string)($parsedOrigin['host'] ?? ''));
    if (isset($parsedOrigin['port'])) {
        $originHost .= ':' . $parsedOrigin['port'];
    }

    $reqHost = strtolower(trim((string)($_SERVER['HTTP_HOST'] ?? '')));
    if ($reqHost !== '' && $originHost === $reqHost) {
        return true;
    }
    $originHostname = strtolower((string)($parsedOrigin['host'] ?? ''));
    $reqHostname = strtolower((string)(parse_url('http://' . $reqHost, PHP_URL_HOST) ?? ''));
    if ($reqHostname !== '' && $originHostname === $reqHostname) {
        return true;
    }

    $appUrl = trim((string)($config['APP_URL'] ?? ''));
    if ($appUrl !== '') {
        $parsedApp = parse_url($appUrl);
        $appHost = strtolower((string)($parsedApp['host'] ?? ''));
        if ($appHost !== '' && $originHostname === $appHost) {
            return true;
        }
    }
    return false;
}

function enforceRateLimit(string $bucket, int $max, int $windowSeconds = 60): void
{
    $now = time();
    $cutoff = $now - $windowSeconds;
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $clientKey = hash('sha256', $bucket . '|' . $ip);

    $store = readGuardedJsonFile('ratelimit.dat.php');
    if (!is_array($store)) {
        $store = [];
    }

    // Prune stale entries
    foreach ($store as $k => $timestamps) {
        if (!is_array($timestamps)) {
            unset($store[$k]);
            continue;
        }
        $fresh = array_values(array_filter($timestamps, static fn($t) => is_int($t) && $t > $cutoff));
        if (count($fresh) === 0) {
            unset($store[$k]);
        } else {
            $store[$k] = $fresh;
        }
    }

    $existing = $store[$clientKey] ?? [];
    if (count($existing) >= $max) {
        header('Retry-After: ' . $windowSeconds);
        sendJson(['error' => 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.'], 429);
    }

    $existing[] = $now;
    $store[$clientKey] = $existing;
    try {
        writeGuardedJsonFile('ratelimit.dat.php', $store);
    } catch (Throwable) {
        // Non-fatal if filesystem is read-only
    }
}

function validateProjectPayload(array $body, ?forcedIdHolder $idOverride = null): array
{
    $rawId = $idOverride !== null ? $idOverride->id : (string)($body['id'] ?? '');
    $id = sanitizeId($rawId);
    if ($id === null) {
        sendJson(['error' => 'شناسه پروژه نامعتبر است.'], 400);
    }
    $name = trim((string)($body['name'] ?? ''));
    if ($name === '' || mb_strlen($name, 'UTF-8') > 160) {
        sendJson(['error' => 'نام پروژه نامعتبر است.'], 400);
    }
    $description = mb_substr((string)($body['description'] ?? ''), 0, 1000, 'UTF-8');
    $category = trim((string)($body['category'] ?? 'custom'));
    if ($category === '' || mb_strlen($category, 'UTF-8') > 64) {
        $category = 'custom';
    }

    $partsInput = $body['parts'] ?? null;
    if (!is_array($partsInput) || count($partsInput) > 200) {
        sendJson(['error' => 'لیست قطعات پروژه نامعتبر است.'], 400);
    }

    $allowedCats = ['chassis', 'drive', 'sensor', 'electronics', 'custom'];
    $parts = [];
    foreach ($partsInput as $part) {
        if (!is_array($part)) {
            sendJson(['error' => 'اطلاعات یکی از قطعات نامعتبر است.'], 400);
        }
        $pId = trim((string)($part['id'] ?? ''));
        $pName = trim((string)($part['name'] ?? ''));
        $pType = trim((string)($part['type'] ?? ''));
        $pCat = (string)($part['category'] ?? 'custom');
        $pMat = trim((string)($part['material'] ?? 'anodized_dark'));
        if ($pId === '' || strlen($pId) > 80 || $pName === '' || mb_strlen($pName, 'UTF-8') > 160 || $pType === '' || strlen($pType) > 64 || !in_array($pCat, $allowedCats, true) || $pMat === '' || strlen($pMat) > 64) {
            sendJson(['error' => 'اطلاعات یکی از قطعات نامعتبر است.'], 400);
        }

        foreach (['position', 'rotation', 'scale'] as $vecKey) {
            $vec = $part[$vecKey] ?? null;
            if (!is_array($vec) || count($vec) !== 3 || !is_numeric($vec[0]) || !is_numeric($vec[1]) || !is_numeric($vec[2]) || !is_finite((float)$vec[0]) || !is_finite((float)$vec[1]) || !is_finite((float)$vec[2])) {
                sendJson(['error' => 'مختصات یکی از قطعات نامعتبر است.'], 400);
            }
        }

        if (isset($part['color']) && $part['color'] !== null && $part['color'] !== '') {
            if (!is_string($part['color']) || preg_match('/^#[0-9a-fA-F]{6}$/', $part['color']) !== 1) {
                sendJson(['error' => 'کد رنگ قطعه نامعتبر است.'], 400);
            }
        }

        $massG = (float)($part['massG'] ?? 0);
        $price = (float)($part['unitPriceToman'] ?? 0);
        $power = (float)($part['powerMa'] ?? 0);
        if (!is_finite($massG) || $massG < 0 || $massG > 500000 || !is_finite($price) || $price < 0 || $price > 500000000 || !is_finite($power) || $power < 0 || $power > 200000) {
            sendJson(['error' => 'مقادیر وزن، قیمت یا مصرف جریان نامعتبر است.'], 400);
        }

        $item = [
            'id' => $pId,
            'name' => $pName,
            'type' => $pType,
            'category' => $pCat,
            'position' => [(float)$part['position'][0], (float)$part['position'][1], (float)$part['position'][2]],
            'rotation' => [(float)$part['rotation'][0], (float)$part['rotation'][1], (float)$part['rotation'][2]],
            'scale' => [(float)$part['scale'][0], (float)$part['scale'][1], (float)$part['scale'][2]],
            'material' => $pMat,
            'massG' => $massG,
            'unitPriceToman' => $price,
            'powerMa' => $power,
        ];

        if (isset($part['sku']) && is_string($part['sku'])) $item['sku'] = mb_substr(trim($part['sku']), 0, 80, 'UTF-8');
        if (isset($part['modelCode']) && is_string($part['modelCode'])) $item['modelCode'] = mb_substr(trim($part['modelCode']), 0, 80, 'UTF-8');
        if (isset($part['color']) && is_string($part['color']) && $part['color'] !== '') $item['color'] = $part['color'];
        if (isset($part['notes']) && is_string($part['notes'])) $item['notes'] = mb_substr($part['notes'], 0, 300, 'UTF-8');
        if (isset($part['visible'])) $item['visible'] = (bool)$part['visible'];
        if (isset($part['locked'])) $item['locked'] = (bool)$part['locked'];
        if (isset($part['importedAssetId']) && is_string($part['importedAssetId'])) $item['importedAssetId'] = substr($part['importedAssetId'], 0, 120);
        if (isset($part['importedFileName']) && is_string($part['importedFileName'])) $item['importedFileName'] = mb_substr($part['importedFileName'], 0, 160, 'UTF-8');
        if (isset($part['dimensionsMm']) && is_array($part['dimensionsMm'])) {
            $dims = [];
            foreach (['width', 'height', 'depth'] as $dk) {
                if (isset($part['dimensionsMm'][$dk]) && is_numeric($part['dimensionsMm'][$dk])) {
                    $dv = (float)$part['dimensionsMm'][$dk];
                    if (is_finite($dv) && $dv > 0 && $dv <= 2500) {
                        $dims[$dk] = $dv;
                    }
                }
            }
            if (count($dims) > 0) $item['dimensionsMm'] = $dims;
        }
        $parts[] = $item;
    }

    $customBomInput = $body['customBom'] ?? [];
    if (!is_array($customBomInput) || count($customBomInput) > 200) {
        sendJson(['error' => 'لیست اقلام سفارشی نامعتبر است.'], 400);
    }
    $customBom = [];
    foreach ($customBomInput as $row) {
        if (!is_array($row)) {
            sendJson(['error' => 'یکی از اقلام سفارشی نامعتبر است.'], 400);
        }
        $cId = trim((string)($row['id'] ?? ''));
        $cLabel = trim((string)($row['label'] ?? ''));
        $cCat = (string)($row['category'] ?? 'custom');
        $qty = (int)($row['quantity'] ?? 1);
        $uMass = (float)($row['unitMassG'] ?? 0);
        $uPrice = (float)($row['unitPriceToman'] ?? 0);
        $uPower = (float)($row['powerMa'] ?? 0);
        if ($cId === '' || strlen($cId) > 80 || $cLabel === '' || mb_strlen($cLabel, 'UTF-8') > 160 || !in_array($cCat, $allowedCats, true) || $qty < 1 || $qty > 10000 || !is_finite($uMass) || $uMass < 0 || $uMass > 500000 || !is_finite($uPrice) || $uPrice < 0 || $uPrice > 500000000 || !is_finite($uPower) || $uPower < 0 || $uPower > 200000) {
            sendJson(['error' => 'یکی از اقلام سفارشی نامعتبر است.'], 400);
        }
        $entry = [
            'id' => $cId,
            'label' => $cLabel,
            'category' => $cCat,
            'quantity' => $qty,
            'unitMassG' => $uMass,
            'unitPriceToman' => $uPrice,
            'powerMa' => $uPower,
        ];
        if (isset($row['notes']) && is_string($row['notes'])) {
            $entry['notes'] = mb_substr($row['notes'], 0, 300, 'UTF-8');
        }
        $customBom[] = $entry;
    }

    $now = gmdate('Y-m-d\TH:i:s.v\Z');
    return [
        'id' => $id,
        'name' => $name,
        'description' => $description,
        'category' => $category,
        'parts' => $parts,
        'customBom' => $customBom,
        'createdAt' => is_string($body['createdAt'] ?? null) ? substr($body['createdAt'], 0, 40) : $now,
        'updatedAt' => $now,
    ];
}

final class forcedIdHolder
{
    public function __construct(public string $id) {}
}
