# Compiles the phase 6 build (firmware/sdkconfig.secure) in its own folder.
# It NEVER flashes: the first boot of this build burns eFuses, which is
# permanent and needs the owner's approval for that board (docs/crypto.md).
# Needs an ESP-IDF v6.0.2 shell (export.ps1).
$ErrorActionPreference = "Stop"
$fw = Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..")) "firmware"
$out = Join-Path $fw "build-secure"
$cfg = Join-Path $out "sdkconfig"

# Always from the committed files, never from an earlier generated config.
if (Test-Path $cfg) { Remove-Item $cfg }
idf.py -C $fw -B $out -D "SDKCONFIG=$cfg" -D "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.secure" build
if ($LASTEXITCODE -ne 0) { throw "secure build failed" }

# Kconfig silently drops options that do not apply, so check the result.
$lines = Get-Content $cfg
$must = @(
    "CONFIG_NVS_ENCRYPTION=y", "CONFIG_NVS_SEC_KEY_PROTECT_USING_HMAC=y", "CONFIG_NVS_SEC_HMAC_EFUSE_KEY_ID=5",
    "CONFIG_SECURE_FLASH_ENC_ENABLED=y", "CONFIG_SECURE_FLASH_ENCRYPTION_MODE_DEVELOPMENT=y",
    "CONFIG_SECURE_FLASH_UART_BOOTLOADER_ALLOW_ENC=y", "CONFIG_SECURE_INSECURE_ALLOW_DL_MODE=y",
    'CONFIG_PARTITION_TABLE_CUSTOM_FILENAME="partitions-secure.csv"'
)
# Any of these could lock the owner out of updating the board.
$never = @(
    "CONFIG_SECURE_BOOT=y", "CONFIG_SECURE_FLASH_ENCRYPTION_MODE_RELEASE=y",
    "CONFIG_SECURE_DISABLE_ROM_DL_MODE=y", "CONFIG_SECURE_ENABLE_SECURE_ROM_DL_MODE=y"
)
$bad = @($must | Where-Object { $lines -notcontains $_ } | ForEach-Object { "missing: $_" })
$bad += @($never | Where-Object { $lines -contains $_ } | ForEach-Object { "must not be set: $_" })
if ($bad.Count -gt 0) {
    Remove-Item (Join-Path $out "*.bin"), (Join-Path $out "flash*args") -ErrorAction SilentlyContinue
    throw "secure build has the wrong options; images removed:`n$($bad -join "`n")"
}
Write-Host "Secure build OK, NOT flashed: $out" -ForegroundColor Green
Write-Host "Flashing it burns eFuses. Read docs/crypto.md first." -ForegroundColor Yellow
