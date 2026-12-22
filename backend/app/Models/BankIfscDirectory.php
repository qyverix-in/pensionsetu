<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BankIfscDirectory extends Model
{
    protected $table = 'bank_ifsc_directory';

    protected $fillable = ['ifsc_code', 'bank_name', 'branch_name', 'city', 'state', 'is_demo'];

    protected function casts(): array
    {
        return ['is_demo' => 'boolean'];
    }
}
