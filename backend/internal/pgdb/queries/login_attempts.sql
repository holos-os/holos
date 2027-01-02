-- name: CreateLoginAttempt :exec
INSERT INTO login_attempts (state_hash, nonce, pkce_verifier, return_path, bootstrap_authorized, created_at, expires_at)
VALUES (@state_hash, @nonce, @pkce_verifier, @return_path, @bootstrap_authorized, @now, @expires_at);

-- name: ConsumeLoginAttempt :one
-- Deleting the row as it is read is what makes an attempt single use.
DELETE FROM login_attempts
WHERE state_hash = @state_hash AND expires_at > @now
RETURNING *;

-- name: DeleteExpiredLoginAttempts :execrows
DELETE FROM login_attempts WHERE expires_at <= @now;
