<?php

namespace App\Providers;

use App\Contracts\Providers\BankVerificationProviderInterface;
use App\Contracts\Providers\CraProviderInterface;
use App\Contracts\Providers\PaymentGatewayInterface;
use App\Models\Application;
use App\Policies\ApplicationPolicy;
use App\Services\Providers\MockBankVerificationProvider;
use App\Services\Providers\MockCraProvider;
use App\Services\Providers\MockPaymentGateway;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(BankVerificationProviderInterface::class, MockBankVerificationProvider::class);
        $this->app->bind(PaymentGatewayInterface::class, MockPaymentGateway::class);
        $this->app->bind(CraProviderInterface::class, MockCraProvider::class);
    }

    public function boot(): void
    {
        Gate::policy(Application::class, ApplicationPolicy::class);
    }
}
