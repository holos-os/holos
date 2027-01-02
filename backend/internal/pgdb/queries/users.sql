-- name: LockBootstrap :exec
-- Held until the transaction ends, so that two sign-ins cannot both find the
-- users table empty. The key is arbitrary but must never change.
SELECT pg_advisory_xact_lock(7310579001);

-- name: HasUsers :one
SELECT EXISTS (SELECT 1 FROM users);

-- name: CreateUser :one
INSERT INTO users (oidc_issuer, oidc_subject, name, email, is_instance_admin, created_at, updated_at)
VALUES (@oidc_issuer, @oidc_subject, @name, @email, @is_instance_admin, @now, @now)
RETURNING id;

-- name: RefreshUserByIdentity :one
-- Finds the user behind an OIDC identity and updates their display data. An empty
-- value means that the provider did not share it, so the old one stays.
UPDATE users
SET name       = coalesce(nullif(@name::text, ''), name),
    email      = coalesce(nullif(@email::text, ''), email),
    updated_at = @now
WHERE oidc_issuer = @oidc_issuer AND oidc_subject = @oidc_subject
RETURNING id;

-- name: CreatePreferences :exec
INSERT INTO user_preferences (user_id, accent_color, time_zone, date_format, time_format, week_start, updated_at)
VALUES (@user_id, @accent_color, @time_zone, @date_format, @time_format, @week_start, @now);

-- name: GetPreferences :one
SELECT * FROM user_preferences WHERE user_id = @user_id;

-- name: UpdatePreferences :one
-- Leaves every column whose argument is NULL as it is.
UPDATE user_preferences
SET theme        = coalesce(sqlc.narg(theme), theme),
    accent_color = coalesce(sqlc.narg(accent_color), accent_color),
    country      = coalesce(sqlc.narg(country), country),
    time_zone    = coalesce(sqlc.narg(time_zone), time_zone),
    date_format  = coalesce(sqlc.narg(date_format), date_format),
    time_format  = coalesce(sqlc.narg(time_format), time_format),
    week_start   = coalesce(sqlc.narg(week_start), week_start),
    updated_at   = @now
WHERE user_id = @user_id
RETURNING *;
