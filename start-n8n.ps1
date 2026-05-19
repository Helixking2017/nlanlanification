$env:N8N_BLOCK_ENV_ACCESS_IN_NODE = "false"
$env:STABILITY_AI_API_KEY = [System.Environment]::GetEnvironmentVariable("STABILITY_AI_API_KEY", "User")
$env:HUGGING_FACE_API_KEY = [System.Environment]::GetEnvironmentVariable("HUGGING_FACE_API_KEY", "User")
Write-Host "Starting n8n with env vars loaded..."
n8n start
