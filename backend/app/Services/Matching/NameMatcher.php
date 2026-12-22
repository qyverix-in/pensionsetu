<?php

namespace App\Services\Matching;

/**
 * Compares two Indian personal names the way a careful human verifier would.
 *
 * Handles what commonly differs between records of the SAME person:
 *  - honorifics and relation words (Shri, Smt, Mr, Dr, Kumari, S/o, W/o ...)
 *  - word order        ("Kumar Ramesh"  vs "Ramesh Kumar")
 *  - initials          ("K. Ramesh"     vs "Kotha Ramesh", "R K Sharma" vs "Ravi Kumar Sharma")
 *  - transliteration   ("Lakshmi"/"Laxmi", "Srinivas"/"Shreenivas", "Venkatesh"/"Wenkatesh")
 *  - a missing middle name / surname-only on one record
 *  - small typing slips (one or two letters)
 *
 * It never rejects on its own: callers map the verdict to "matches", "please confirm"
 * (the applicant confirms both names are theirs) or "human review".
 */
final class NameMatcher
{
    public const MATCH = 'match';
    public const CONFIRM = 'confirm';
    public const REVIEW = 'review';

    private const STOP_WORDS = [
        'mr', 'mrs', 'ms', 'miss', 'dr', 'shri', 'sri', 'shree', 'smt', 'srimati', 'shrimati',
        'kumari', 'km', 'kum', 'late', 'master', 'md', 'mohd',
        'so', 'do', 'wo', 'co', 'son', 'daughter', 'wife', 'of',
    ];

    /**
     * @return array{score: int, verdict: string, reasons: array<int, string>}
     */
    public static function compare(string $a, string $b): array
    {
        $ta = self::tokens($a);
        $tb = self::tokens($b);
        if (!$ta || !$tb) {
            return ['score' => 0, 'verdict' => self::REVIEW, 'reasons' => ['empty']];
        }

        $reasons = [];
        if ($ta === $tb) {
            return ['score' => 100, 'verdict' => self::MATCH, 'reasons' => ['exact']];
        }

        $sa = $ta; sort($sa);
        $sb = $tb; sort($sb);
        if ($sa === $sb) {
            return ['score' => 98, 'verdict' => self::MATCH, 'reasons' => ['word_order']];
        }

        // Align the shorter name's words onto the longer name's words (each used once).
        [$short, $long] = count($ta) <= count($tb) ? [$ta, $tb] : [$tb, $ta];
        $used = [];
        $total = 0.0;
        foreach ($short as $tok) {
            $best = 0.0;
            $bestIdx = null;
            $bestWhy = null;
            foreach ($long as $i => $cand) {
                if (isset($used[$i])) continue;
                [$s, $why] = self::tokenScore($tok, $cand);
                if ($s > $best) {
                    $best = $s;
                    $bestIdx = $i;
                    $bestWhy = $why;
                }
            }
            if ($bestIdx !== null) {
                $used[$bestIdx] = true;
                if ($bestWhy) $reasons[] = $bestWhy;
            }
            $total += $best;
        }

        $score = $total / count($short);

        // Words present only on the longer record (e.g. a middle name) cost a little,
        // not a lot: records often omit them.
        $extra = count($long) - count($short);
        if ($extra > 0) {
            $score -= min(12, 6 * $extra);
            $reasons[] = 'extra_name_part';
        }

        // A single given name against a full name is plausible but thin evidence: ask.
        if (count($short) === 1 && count($long) > 1) {
            $score = min($score, 85);
        }

        $score = (int) max(0, min(100, round($score)));
        $verdict = $score >= 90 ? self::MATCH : ($score >= 70 ? self::CONFIRM : self::REVIEW);

        return ['score' => $score, 'verdict' => $verdict, 'reasons' => array_values(array_unique($reasons))];
    }

    public static function score(string $a, string $b): int
    {
        return self::compare($a, $b)['score'];
    }

    /** @return array{0: float, 1: string|null} score 0-100 and the reason it differs */
    private static function tokenScore(string $x, string $y): array
    {
        if ($x === $y) return [100.0, null];

        // Initial against full word: "k" ~ "kotha"
        if (strlen($x) === 1 || strlen($y) === 1) {
            return $x[0] === $y[0] ? [95.0, 'initials'] : [0.0, null];
        }

        if (self::phonetic($x) === self::phonetic($y)) {
            return [96.0, 'transliteration'];
        }

        $max = max(strlen($x), strlen($y));
        $lev = levenshtein($x, $y);
        $ratio = (1 - $lev / $max) * 100;
        similar_text($x, $y, $sim);
        $s = max($ratio, $sim);

        return [$s, $s >= 70 ? 'spelling' : null];
    }

    /** Collapses common romanisation differences of Indian names. */
    private static function phonetic(string $w): string
    {
        $w = strtr($w, ['x' => 'ksh', 'q' => 'k', 'z' => 'j', 'w' => 'v', 'y' => 'i']);
        $w = str_replace(['ksh', 'sh', 'th', 'dh', 'bh', 'ph', 'kh', 'gh', 'ch', 'jh'], ['x', 's', 't', 'd', 'b', 'f', 'k', 'g', 'c', 'j'], $w);
        $w = str_replace(['aa', 'ee', 'ii', 'oo', 'uu'], ['a', 'i', 'i', 'u', 'u'], $w);
        $w = preg_replace('/(.)\1+/', '$1', $w);           // double letters
        $w = preg_replace('/(?<=.)[aeiou]+$/', '', $w);      // trailing vowel: Rama/Ram
        $w = preg_replace('/(?<=.)[aeiou]/', '', $w);        // inner vowels
        return $w;
    }

    /** @return array<int, string> */
    private static function tokens(string $s): array
    {
        $s = strtolower(trim($s));
        $s = preg_replace('/[^a-z\s]/', ' ', $s);            // punctuation, digits
        $parts = preg_split('/\s+/', trim($s)) ?: [];
        return array_values(array_filter($parts, fn ($p) => $p !== '' && !in_array($p, self::STOP_WORDS, true)));
    }
}
