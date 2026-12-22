<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReviewComment extends Model
{
    protected $fillable = ['application_id', 'user_id', 'visibility', 'section', 'comment'];

    public function application(): BelongsTo { return $this->belongsTo(Application::class); }
    public function author(): BelongsTo { return $this->belongsTo(User::class, 'user_id'); }
}
