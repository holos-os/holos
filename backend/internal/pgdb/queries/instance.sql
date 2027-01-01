-- name: GetInstanceSettings :one
SELECT accent_color FROM instance;

-- name: UpdateInstanceSettings :one
UPDATE instance
SET accent_color = coalesce(sqlc.narg(accent_color), accent_color)
RETURNING accent_color;

-- name: GetSetupProgress :one
SELECT
    EXISTS (SELECT 1 FROM users) AS has_users,
    setup_step,
    setup_completed_at
FROM instance;

-- name: LockSetupProgress :one
-- Serialises step changes. Use inside a transaction.
SELECT setup_step, setup_completed_at FROM instance FOR UPDATE;

-- name: SetSetupStep :exec
UPDATE instance SET setup_step = @setup_step;

-- name: CompleteSetup :exec
UPDATE instance SET setup_completed_at = @completed_at::timestamptz;
