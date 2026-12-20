$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$buildDir = Join-Path $repoRoot "build\host-tests"
$gcc = Get-Command gcc -ErrorAction SilentlyContinue
if (-not $gcc) {
    throw "Host gcc is required to run the C unit tests."
}

New-Item -ItemType Directory -Force $buildDir | Out-Null
Push-Location $repoRoot
try {
    function Build-And-Run {
        param(
            [Parameter(Mandatory)] [string]$Name,
            [Parameter(Mandatory)] [string[]]$Arguments
        )

        $executable = Join-Path $buildDir "$Name.exe"
        & $gcc.Source @Arguments -o $executable
        if ($LASTEXITCODE -ne 0) {
            throw "Host test compilation failed: $Name"
        }
        & $executable
        if ($LASTEXITCODE -ne 0) {
            throw "Host test failed: $Name"
        }
    }

    $common = @("-std=c11", "-Wall", "-Wextra", "-Werror", "-Wshadow", "-Wconversion", "-Wno-sign-conversion")
    $gps = "firmware/components/svy_gps"
    $rec = "firmware/components/svy_record"
    $srv = "firmware/components/svy_survey"
    $seal = "firmware/components/svy_seal"
    $ble = "firmware/components/svy_ble"
    $api = "firmware/components/svy_api"
    $link = "firmware/components/svy_link"
    $board = "firmware/components/svy_board"
    $app = "firmware/components/svy_app"
    $scan = "firmware/components/svy_scanner"

    # Vendored minmea: built once with its own (relaxed) warnings, then linked.
    $minmeaDir = "firmware/components/minmea"
    $minmea = Join-Path $buildDir "minmea.o"
    & $gcc.Source -std=c11 -O1 "-Dtimegm=mktime" -c "$minmeaDir/minmea.c" -o $minmea
    if ($LASTEXITCODE -ne 0) {
        throw "minmea compilation failed"
    }

    Build-And-Run "test_nmea" ($common + @(
        "-I$gps/include", "-isystem", $minmeaDir, "Tests/esp32/test_nmea.c", "$gps/svy_nmea.c", $minmea
    ))
    Build-And-Run "test_gps" ($common + @(
        "-I$gps/include", "-isystem", $minmeaDir, "Tests/esp32/test_gps.c", "$gps/svy_gps.c",
        "$gps/svy_nmea.c", $minmea
    ))
    Build-And-Run "test_ubx" ($common + @(
        "-I$gps/include", "Tests/esp32/test_ubx.c", "$gps/svy_ubx.c"
    ))
    Build-And-Run "test_record" ($common + @(
        "-I$rec/include", "Tests/esp32/test_record.c", "$rec/svy_record.c"
    ))
    Build-And-Run "test_survey" ($common + @(
        "-I$rec/include", "-I$srv/include", "Tests/esp32/test_survey.c", "$srv/svy_survey.c", "-lm"
    ))
    Build-And-Run "test_seal_format" ($common + @(
        "-I$rec/include", "-I$seal/include", "Tests/esp32/test_seal_format.c", "$seal/svy_seal_format.c"
    ))
    Build-And-Run "test_recorder" ($common + @(
        "-I$rec/include", "-I$seal/include", "-I$app/include",
        "Tests/esp32/test_recorder.c", "$app/svy_recorder.c", "$rec/svy_record.c"
    ))
    Build-And-Run "test_led_color" ($common + @(
        "-I$rec/include", "-I$seal/include", "-I$app/include",
        "Tests/esp32/test_led_color.c", "$app/svy_led_color.c"
    ))
    Build-And-Run "test_scan_util" ($common + @(
        "-I$gps/include", "-I$rec/include", "-I$scan/include", "-isystem", $minmeaDir,
        "Tests/esp32/test_scan_util.c", "$scan/svy_scan_util.c"
    ))
    Build-And-Run "test_scan_sched" ($common + @(
        "-I$gps/include", "-I$rec/include", "-I$scan/include", "-isystem", $minmeaDir,
        "Tests/esp32/test_scan_sched.c", "$scan/svy_scan_sched.c", "$scan/svy_scan_util.c"
    ))
    Build-And-Run "test_store_probe" ($common + @(
        "-I$seal/include", "Tests/esp32/test_store_probe.c", "$seal/svy_store_probe.c"
    ))
    Build-And-Run "test_ble_status" ($common + @(
        "-I$rec/include", "-I$srv/include", "-I$ble/include",
        "Tests/esp32/test_ble_status.c", "$ble/svy_ble_status.c"
    ))
    Build-And-Run "test_api_json" ($common + @(
        "-I$rec/include", "-I$srv/include", "-I$api/include",
        "Tests/esp32/test_api_json.c", "$api/svy_api_json.c", "$srv/svy_survey.c", "-lm"
    ))
    Build-And-Run "test_frame" ($common + @(
        "-I$link/include", "Tests/esp32/test_frame.c", "$link/svy_frame.c"
    ))
    Build-And-Run "test_button" ($common + @(
        "-I$board/include", "Tests/esp32/test_button.c", "$board/svy_button.c"
    ))

    # Python reader against the shared vectors (the JS reader runs in web/ via vitest).
    $python = Get-Command python -ErrorAction SilentlyContinue
    if (-not $python) {
        throw "Python is required for the session-format vector tests."
    }
    & $python.Source "Tests/test_svy_tool.py"
    if ($LASTEXITCODE -ne 0) {
        throw "Python session tool tests failed."
    }

    Write-Host "All host tests passed." -ForegroundColor Green
} finally {
    Pop-Location
}
