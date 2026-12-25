<?php
declare(strict_types=1);

define('RAZI_API', true);

require_once __DIR__ . '/security.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/sql_export.php';

$config = require __DIR__ . '/config.php';
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

// Rate limiting & same-origin CSRF protection
enforceRateLimit('general', 120, 60);
if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true) && !isAllowedOrigin($config)) {
    sendJson(['error' => 'درخواست از مبدأ غیرمجاز مسدود شد.'], 403);
}

// Resolve route relative to /api/ (works under /api/..., /ert/api/..., or ?route=...)
$route = '';
if (isset($_GET['route']) && is_string($_GET['route'])) {
    $route = '/' . ltrim($_GET['route'], '/');
} else {
    $uriPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?? '/');
    $apiPos = strpos($uriPath, '/api');
    if ($apiPos !== false) {
        $route = substr($uriPath, $apiPos + 4);
    }
    $route = '/' . ltrim((string)$route, '/');
}
$route = rtrim($route, '/');
if ($route === '') {
    $route = '/';
}

try {
    $pdo = connectMysql($config);
    $secret = getSessionSecret($config, $pdo);

    $requireAuth = static function () use ($config, $pdo, $secret): void {
        $status = getAuthStatusPhp($config, $pdo);
        if (!$status['protectionEnabled']) {
            return;
        }
        $token = getBearerToken();
        if (!verifySessionToken($token, $secret)) {
            sendJson([
                'error' => 'برای انجام این عملیات ابتدا رمز مدیریت را وارد کنید.',
                'code' => 'AUTH_REQUIRED',
            ], 401);
        }
    };

    // --- Auth Routes ---
    if ($route === '/auth/status' && $method === 'GET') {
        $status = getAuthStatusPhp($config, $pdo);
        $authenticated = $status['protectionEnabled']
            ? verifySessionToken(getBearerToken(), $secret)
            : false;
        sendJson([
            'protectionEnabled' => $status['protectionEnabled'],
            'source' => $status['source'],
            'authenticated' => $authenticated,
        ]);
    }

    if ($route === '/auth/setup' && $method === 'POST') {
        enforceRateLimit('auth', 10, 60);
        $body = readJsonBody();
        $password = (string)($body['password'] ?? '');
        if (strlen($password) < 8 || strlen($password) > 128) {
            sendJson(['error' => 'رمز مدیریت باید حداقل ۸ کاراکتر باشد.'], 400);
        }
        if (!claimAdminPasswordPhp($config, $pdo, $password)) {
            sendJson(['error' => 'رمز مدیریت قبلاً تنظیم شده است. لطفاً برای ورود از رمز فعلی استفاده کنید.'], 409);
        }
        $token = createSessionToken($secret, 'admin');
        sendJson([
            'token' => $token,
            'protectionEnabled' => true,
            'source' => 'claimed',
            'authenticated' => true,
        ], 201);
    }

    if ($route === '/auth/login' && $method === 'POST') {
        enforceRateLimit('auth', 10, 60);
        $body = readJsonBody();
        $password = (string)($body['password'] ?? '');
        if ($password === '' || strlen($password) > 128) {
            sendJson(['error' => 'لطفاً رمز مدیریت را وارد کنید.'], 400);
        }
        $status = getAuthStatusPhp($config, $pdo);
        if (!$status['protectionEnabled']) {
            sendJson(['error' => 'هنوز رمز مدیریتی تنظیم نشده است.'], 409);
        }
        if (!verifyAdminPasswordPhp($config, $pdo, $password)) {
            sendJson(['error' => 'رمز مدیریت نادرست است.'], 401);
        }
        $token = createSessionToken($secret, 'admin');
        sendJson([
            'token' => $token,
            'protectionEnabled' => true,
            'source' => $status['source'],
            'authenticated' => true,
        ]);
    }

    if ($route === '/auth/logout' && $method === 'POST') {
        enforceRateLimit('auth', 10, 60);
        sendJson(['ok' => true]);
    }

    // --- Projects Routes ---
    if ($route === '/projects' && $method === 'GET') {
        sendJson(['projects' => listProjectsPhp($pdo)]);
    }

    if ($route === '/projects' && $method === 'POST') {
        $requireAuth();
        $payload = validateProjectPayload(readJsonBody());
        $saved = saveProjectPhp($pdo, $payload);
        sendJson(['project' => $saved], 201);
    }

    if (preg_match('#^/projects/([^/]+)$#', $route, $matches) === 1) {
        $id = sanitizeId(rawurldecode($matches[1]));
        if ($id === null) {
            sendJson(['error' => 'شناسه پروژه نامعتبر است.'], 400);
        }

        if ($method === 'GET') {
            $project = getProjectByIdPhp($pdo, $id);
            if ($project === null) {
                sendJson(['error' => 'پروژه مورد نظر پیدا نشد.'], 404);
            }
            sendJson(['project' => $project]);
        }

        if ($method === 'PUT') {
            $requireAuth();
            $payload = validateProjectPayload(readJsonBody(), new forcedIdHolder($id));
            $saved = saveProjectPhp($pdo, $payload);
            sendJson(['project' => $saved]);
        }

        if ($method === 'DELETE') {
            $requireAuth();
            if (!deleteProjectPhp($pdo, $id)) {
                sendJson(['error' => 'پروژه یافت نشد.'], 404);
            }
            sendJson(['ok' => true]);
        }
    }

    // --- MySQL Backup Export ---
    if ($route === '/export/mysql' && $method === 'GET') {
        enforceRateLimit('export', 15, 60);
        $requireAuth();
        $projects = [];
        if (array_key_exists('projectId', $_GET)) {
            if (!is_string($_GET['projectId'])) {
                sendJson(['error' => 'شناسه پروژه نامعتبر است.'], 400);
            }
            $projectId = sanitizeId($_GET['projectId']);
            if ($projectId === null) {
                sendJson(['error' => 'شناسه پروژه نامعتبر است.'], 400);
            }
            $single = getProjectByIdPhp($pdo, $projectId);
            if ($single === null) {
                sendJson(['error' => 'پروژه مورد نظر پیدا نشد.'], 404);
            }
            $projects = [$single];
        } else {
            $projects = listAllProjectsFullPhp($pdo);
        }

        $sql = buildMysqlDumpPhp($projects, (string)($config['MYSQL_DATABASE'] ?? 'razi_robotic_studio'));
        http_response_code(200);
        sendSecurityHeaders('application/sql; charset=utf-8');
        header('Content-Disposition: attachment; filename="razi-robotic-mysql-backup.sql"');
        echo $sql;
        exit;
    }

    // --- Optional AI Generation Endpoint ---
    if ($route === '/ai/generate-blueprint' && $method === 'POST') {
        enforceRateLimit('ai', 10, 60);
        $requireAuth();
        sendJson([
            'error' => 'سرویس تولید مستقیم روی هاست اشتراکی فعال نیست. لطفاً پرامپت آماده را کپی کرده و در هوش مصنوعی دلخواه قرار دهید، سپس کد JSON را در بخش پایین وارد کنید.',
        ], 503);
    }

    sendJson(['error' => 'مسیر درخواستی یافت نشد.'], 404);
} catch (Throwable) {
    sendJson(['error' => 'خطای داخلی سرور رخ داد.'], 500);
}
