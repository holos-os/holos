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
-- Like GetSetupProgress, but makes other transactions that change it wait.
SELECT
    EXISTS (SELECT 1 FROM users) AS has_users,
    setup_step,
    setup_completed_at
FROM instance
FOR UPDATE;

-- name: SaveSetupProgress :exec
UPDATE instance SET setup_step = @setup_step, setup_completed_at = sqlc.narg(setup_completed_at);
