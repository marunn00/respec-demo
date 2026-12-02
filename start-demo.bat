@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================
echo   re:spec v2 공유 데모 원클릭 실행기
echo ========================================

where node >nul 2>nul
if errorlevel 1 (
  echo [오류] Node.js가 설치되어 있지 않습니다.
  echo https://nodejs.org 에서 Node.js 20 이상^(LTS^)을 설치한 뒤 다시 실행해 주세요.
  pause
  exit /b 1
)

if not exist "node_modules\next" (
  echo [1/4] 필요한 패키지를 설치하는 중입니다... ^(최초 1회만 소요^)
  call npm install
  if errorlevel 1 (
    echo [오류] 패키지 설치에 실패했습니다.
    pause
    exit /b 1
  )
) else (
  echo [1/4] 패키지 설치 확인 완료 ^(건너뜀^)
)

if not exist "apps\web\.env" (
  copy /Y ".env.example" "apps\web\.env" >nul
  echo [2/4] 기본 환경 설정 파일^(apps\web\.env^)을 자동 생성했습니다.
) else (
  echo [2/4] 기존 환경 설정 파일^(apps\web\.env^)을 유지합니다.
)

echo [3/4] 로컬 데이터베이스^(SQLite^)와 데모 계정을 준비하는 중입니다...
pushd "apps\web"
call npx prisma generate >nul
if not exist "prisma\dev.db" (
  call npx prisma db push --force-reset --skip-generate >nul
  call npm run seed
) else (
  call npx prisma db push --skip-generate >nul
)
popd

echo [4/4] 데모 서버를 시작합니다... ^(http://localhost:3000^)
echo       체험 계정: demo / jisu / minsu
echo       종료하려면 이 창에서 Ctrl + C 를 누르세요.
start "" cmd /c "timeout /t 5 /nobreak >nul && start http://localhost:3000"
call npm run dev:web
