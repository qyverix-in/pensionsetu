<?php

namespace App\Providers;

use App\Contracts\Providers\BankVerificationProviderInterface;
use App\Contracts\Providers\CraProviderInterface;
use App\Contracts\Providers\IdentityProviderInterface;
use App\Contracts\Providers\PaymentGatewayInterface;
use App\Contracts\Providers\SmsGatewayInterface;
use App\Models\Application;
use App\Policies\ApplicationPolicy;
use App\Services\Providers\LogSmsGateway;
use App\Services\Providers\QyverixSmsGateway;
use App\Services\Providers\MockBankVerificationProvider;
use App\Services\Providers\MockCraProvider;
use App\Services\Providers\MockIdentityProvider;
use App\Services\Providers\MockPaymentGateway;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use InvalidArgumentException;
use RuntimeException;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Driver name => implementation. Register licensed production adapters here.
     */
    private const DRIVERS = [
        BankVerificationProviderInterface::class => ['config' => 'pensionsetu.providers.bank', 'drivers' => ['mock' => MockBankVerificationProvider::class]],
        PaymentGatewayInterface::class => ['config' => 'pensionsetu.providers.payment', 'drivers' => ['mock' => MockPaymentGateway::class]],
        CraProviderInterface::class => ['config' => 'pensionsetu.providers.cra', 'drivers' => ['mock' => MockCraProvider::class]],
        IdentityProviderInterface::class => ['config' => 'pensionsetu.providers.identity', 'drivers' => ['mock' => MockIdentityProvider::class]],
        SmsGatewayInterface::class => ['config' => 'pensionsetu.sms.driver', 'drivers' => ['log' => LogSmsGateway::class, 'qyverix' => QyverixSmsGateway::class]],
    ];

    public function register(): void
    {
        foreach (self::DRIVERS as $contract => $spec) {
            $this->app->bind($contract, function ($app, array $params = []) use ($contract, $spec) {
                $driver = (string) config($spec['config']);
                $class = $spec['drivers'][$driver] ?? null;
                if (!$class) {
                    throw new InvalidArgumentException("Unsupported driver '{$driver}' for {$contract}.");
                }
                // Simulated integrations would "verify" anyone and issue placeholder PRANs.
                // They must never silently serve real applicants.
                if ($driver === 'mock' && $app->environment('production')
                    && !config('pensionsetu.providers.allow_simulated_in_production')) {
                    throw new RuntimeException("{$contract} is configured with the simulated 'mock' driver in production. Bind a licensed adapter, or set PENSIONSETU_ALLOW_SIMULATED_PROVIDERS=true for a controlled pilot.");
                }
                return $app->make($class, $params);
            });
        }
    }

    public function boot(): void
    {
        Gate::policy(Application::class, ApplicationPolicy::class);

        // Password reset e-mails must link to the SPA, not a server-rendered Laravel route.
        ResetPassword::createUrlUsing(function ($user, string $token) {
            return rtrim((string) config('pensionsetu.frontend_url'), '/')
                . '/reset-password?token=' . urlencode($token)
                . '&email=' . urlencode($user->getEmailForPasswordReset());
        });

        RateLimiter::for('auth', fn (Request $request) => Limit::perMinute(20)->by($request->ip()));
        RateLimiter::for('otp', fn (Request $request) => [
            Limit::perMinute(5)->by('otp-ip:' . $request->ip()),
            Limit::perHour(20)->by('otp-ip-hour:' . $request->ip()),
        ]);
        // Named limiters get their own counter. Plain `throttle:X,Y` keys only on the user id and
        // would share (and double-count) the group-wide API limiter.
        $byUser = fn (Request $request) => (string) ($request->user()?->id ?: $request->ip());
        RateLimiter::for('uploads', fn (Request $request) => Limit::perMinute(30)->by($byUser($request)));
        RateLimiter::for('submit', fn (Request $request) => Limit::perMinute(10)->by($byUser($request)));
        RateLimiter::for('password-change', fn (Request $request) => Limit::perMinute(6)->by($byUser($request)));
        RateLimiter::for('account-export', fn (Request $request) => Limit::perMinute(5)->by($byUser($request)));
        RateLimiter::for('account-delete', fn (Request $request) => Limit::perMinute(5)->by($byUser($request)));
    }
}
