-- name: CreateSession :exec
INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, created_at, last_active_at, expires_at)
VALUES (@user_id, @token_hash, @user_agent, @ip_address, @now, @now, @expires_at);

-- name: GetActiveSession :one
-- idle_cutoff is the earliest last_active_at that is still within the idle limit.
SELECT
    sessions.id,
    sessions.user_id,
    sessions.last_active_at,
    users.name,
    users.email,
    users.is_instance_admin
FROM sessions
JOIN users ON users.id = sessions.user_id
WHERE sessions.token_hash = @token_hash
  AND sessions.expires_at > @now
  AND sessions.last_active_at > @idle_cutoff;

-- name: TouchSession :exec
UPDATE sessions SET last_active_at = @now WHERE id = @id AND last_active_at < @now;

-- name: DeleteSessionByTokenHash :exec
DELETE FROM sessions WHERE token_hash = @token_hash;

-- name: DeleteExpiredSessions :execrows
DELETE FROM sessions WHERE expires_at <= @now OR last_active_at <= @idle_cutoff;
