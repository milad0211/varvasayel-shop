<?php
/**
 * Varvasayel (varvasayel.ir) — Unified SMS Service Dispatcher v5.2
 * Supports: Kavenegar (Lookup Pattern), Melipayamak (Shared Service), and SMS.ir (Fast Send)
 */
declare(strict_types=1);

class VarvasayelSmsService
{
    private array $config;

    public function __construct(array $appConfig)
    {
        $this->config = $appConfig["sms"] ?? [];
    }

    public function isEnabled(): bool
    {
        return !empty($this->config["enabled"]) && !empty($this->config["api_key"]);
    }

    /**
     * Sends an OTP Verification Code via Pattern Service (Bypasses Telecom Blacklist)
     */
    public function sendOtp(string $receptorMobile, string $token): array
    {
        $receptor = preg_replace("/[^0-9]/", "", $receptorMobile);
        if (substr($receptor, 0, 4) === "0098" && strlen($receptor) === 14) {
            $receptor = "0" . substr($receptor, 4);
        } elseif (substr($receptor, 0, 2) === "98" && strlen($receptor) === 12) {
            $receptor = "0" . substr($receptor, 2);
        }

        if (!$this->isEnabled()) {
            return [
                "ok"      => true,
                "mode"    => "simulated",
                "message" => "ارسال پیامک شبیه‌سازی شد (سرویس پیامک در config.php فعال نشده است).",
                "code"    => $token,
            ];
        }

        $provider = strtolower((string)($this->config["provider"] ?? "smsir"));
        $apiKey = (string)($this->config["api_key"] ?? "");
        $template = (string)($this->config["otp_template"] ?? "varvasayel-verify");

        if ($provider === "kavenegar") {
            $url = "https://api.kavenegar.com/v1/" . rawurlencode($apiKey) . "/verify/lookup.json";
            $params = [
                "receptor" => $receptor,
                "token"    => $token,
                "template" => $template,
            ];
            return $this->postHttp($url, $params);
        }

        if ($provider === "smsir" || $provider === "sms.ir") {
            $url = "https://api.sms.ir/v1/send/verify";
            $templateId = (int)($this->config["template_id"] ?? $this->config["otp_template_id"] ?? 100000);
            $paramName = (string)($this->config["otp_param_name"] ?? "Code");

            // Build parameters supporting both primary name and uppercase fallback
            $parameters = [
                ["name" => $paramName, "value" => (string)$token]
            ];
            if (strtoupper($paramName) !== $paramName) {
                $parameters[] = ["name" => strtoupper($paramName), "value" => (string)$token];
            }

            $payload = [
                "mobile"     => $receptor,
                "templateId" => $templateId,
                "parameters" => $parameters,
            ];
            return $this->postJson($url, $payload, [
                "x-api-key: " . $apiKey,
                "Content-Type: application/json",
                "Accept: application/json"
            ]);
        }

        if ($provider === "melipayamak") {
            $url = "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber";
            $params = [
                "username" => (string)($this->config["username"] ?? ""),
                "password" => (string)($this->config["password"] ?? $apiKey),
                "text"     => [$token],
                "to"       => $receptor,
                "bodyId"   => (int)($this->config["body_id"] ?? 0),
            ];
            return $this->postJson($url, $params);
        }

        return ["ok" => false, "error" => "Unsupported SMS provider: " . $provider];
    }

    /**
     * Sends an Order Success Notification to the Customer
     */
    public function sendOrderConfirmation(string $receptorMobile, string $orderCode, int $totalToman): array
    {
        $receptor = preg_replace("/[^0-9]/", "", $receptorMobile);
        if (substr($receptor, 0, 4) === "0098" && strlen($receptor) === 14) {
            $receptor = "0" . substr($receptor, 4);
        } elseif (substr($receptor, 0, 2) === "98" && strlen($receptor) === 12) {
            $receptor = "0" . substr($receptor, 2);
        }

        if (!$this->isEnabled()) {
            return ["ok" => true, "mode" => "simulated"];
        }

        $provider = strtolower((string)($this->config["provider"] ?? "smsir"));
        $apiKey = (string)($this->config["api_key"] ?? "");
        $template = (string)($this->config["order_template"] ?? "varvasayel-order");

        if ($provider === "smsir" || $provider === "sms.ir") {
            $url = "https://api.sms.ir/v1/send/verify";
            $templateId = (int)($this->config["order_template_id"] ?? 200000);
            $payload = [
                "mobile"     => $receptor,
                "templateId" => $templateId,
                "parameters" => [
                    ["name" => "OrderCode", "value" => (string)$orderCode],
                    ["name" => "ORDERCODE", "value" => (string)$orderCode],
                    ["name" => "Total", "value" => (string)number_format($totalToman)],
                    ["name" => "TOTAL", "value" => (string)number_format($totalToman)]
                ]
            ];
            return $this->postJson($url, $payload, [
                "x-api-key: " . $apiKey,
                "Content-Type: application/json",
                "Accept: application/json"
            ]);
        }

        if ($provider === "kavenegar") {
            $url = "https://api.kavenegar.com/v1/" . rawurlencode($apiKey) . "/verify/lookup.json";
            $params = [
                "receptor" => $receptor,
                "token"    => $orderCode,
                "token2"   => (string)number_format($totalToman),
                "template" => $template,
            ];
            return $this->postHttp($url, $params);
        }

        return ["ok" => true];
    }

    /**
     * Sends a Shipping / Postal Tracking Notification to the Customer
     */
    public function sendShippingNotification(string $receptorMobile, string $orderCode, string $postalTrackingCode): array
    {
        $receptor = preg_replace("/[^0-9]/", "", $receptorMobile);
        if (substr($receptor, 0, 4) === "0098" && strlen($receptor) === 14) {
            $receptor = "0" . substr($receptor, 4);
        } elseif (substr($receptor, 0, 2) === "98" && strlen($receptor) === 12) {
            $receptor = "0" . substr($receptor, 2);
        }

        if (!$this->isEnabled()) {
            return ["ok" => true, "mode" => "simulated"];
        }

        $provider = strtolower((string)($this->config["provider"] ?? "smsir"));
        $apiKey = (string)($this->config["api_key"] ?? "");

        if ($provider === "smsir" || $provider === "sms.ir") {
            $templateId = (int)($this->config["shipping_template_id"] ?? 0);
            if ($templateId <= 0) {
                return ["ok" => false, "error" => "شناسه قالب ارسال پستی در config.php تنظیم نشده است."];
            }
            $url = "https://api.sms.ir/v1/send/verify";
            $payload = [
                "mobile"     => $receptor,
                "templateId" => $templateId,
                "parameters" => [
                    ["name" => "PostalCode", "value" => (string)$postalTrackingCode],
                    ["name" => "POSTALCODE", "value" => (string)$postalTrackingCode],
                    ["name" => "OrderCode", "value" => (string)$orderCode],
                    ["name" => "ORDERCODE", "value" => (string)$orderCode]
                ]
            ];
            return $this->postJson($url, $payload, [
                "x-api-key: " . $apiKey,
                "Content-Type: application/json",
                "Accept: application/json"
            ]);
        }

        return ["ok" => true];
    }

    private function postHttp(string $url, array $params): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => http_build_query($params),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 8,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $resp = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        $json = is_string($resp) ? json_decode($resp, true) : null;
        return [
            "ok"     => ($status >= 200 && $status < 300),
            "status" => $status,
            "json"   => $json,
        ];
    }

    private function postJson(string $url, array $payload, array $headers = ["Content-Type: application/json"]): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => json_encode($payload, JSON_UNESCAPED_UNICODE),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_TIMEOUT        => 10,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $resp = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        $json = is_string($resp) ? json_decode($resp, true) : null;
        $isOk = ($status >= 200 && $status < 300 && (!is_array($json) || ($json["status"] ?? 1) === 1));

        return [
            "ok"        => $isOk,
            "status"    => $status,
            "json"      => $json,
            "raw"       => is_string($resp) ? substr($resp, 0, 500) : null,
            "curlError" => $curlErr ?: null,
        ];
    }
}
