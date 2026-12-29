#!/usr/bin/env bash
# Gera uma release keystore local (fora do repositório) para assinar as APKs
# Android de forma estável — necessária para que as atualizações sideload
# instalem por cima da versão anterior (Android exige a mesma assinatura).
#
# Uso: bash scripts/mobile/create-keystore.sh
#
# Cria em ~/.config/ulises/:
#   android-release.keystore      chave privada (backup obrigatório!)
#   android-release.keystore.b64  base64 de uma linha (GitHub Secret ANDROID_KEYSTORE_BASE64)
#   android-release.env           alias + passwords (GitHub Secrets restantes)
#
# Depois adiciona em GitHub → repo → Settings → Secrets and variables → Actions:
#   ANDROID_KEYSTORE_BASE64   = conteúdo de android-release.keystore.b64
#   ANDROID_KEYSTORE_PASSWORD = linha ANDROID_KEYSTORE_PASSWORD do .env
#   ANDROID_KEY_ALIAS         = linha ANDROID_KEY_ALIAS do .env
#   ANDROID_KEY_PASSWORD      = linha ANDROID_KEY_PASSWORD do .env
set -euo pipefail

DEST_DIR="${ULISES_KEYSTORE_DIR:-$HOME/.config/ulises}"
KEYSTORE="$DEST_DIR/android-release.keystore"
B64="$DEST_DIR/android-release.keystore.b64"
ENVFILE="$DEST_DIR/android-release.env"
ALIAS="ulises"

if [ -f "$KEYSTORE" ]; then
  echo "Já existe $KEYSTORE — não vou sobrescrever (perdias a capacidade de atualizar APKs antigas)." >&2
  echo "Para regenerar, move/apaga manualmente esse ficheiro." >&2
  exit 1
fi

if ! command -v keytool >/dev/null 2>&1; then
  echo "keytool não encontrado (instala um JDK: sudo pacman -S jdk-openjdk)." >&2
  exit 1
fi

mkdir -p "$DEST_DIR"
chmod 700 "$DEST_DIR"

rand_secret() {
  # 24 caracteres alfanuméricos (sem caracteres problemáticos para shell/gradle)
  openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 24
}

STORE_PASS="$(rand_secret)"
KEY_PASS="$STORE_PASS"

keytool -genkeypair -noprompt \
  -keystore "$KEYSTORE" \
  -alias "$ALIAS" \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$STORE_PASS" -keypass "$KEY_PASS" \
  -dname "CN=Ulises, OU=Mobile, O=Ulises, L=Lisboa, ST=Lisboa, C=PT" >/dev/null

base64 -w0 "$KEYSTORE" > "$B64"
cat > "$ENVFILE" <<EOF
# Guarda estes valores nos GitHub Secrets do repositório cleivaj/ulises.
# NÃO fazer commit nem partilhar. Faz backup da keystore + passwords.
ANDROID_KEY_ALIAS=$ALIAS
ANDROID_KEYSTORE_PASSWORD=$STORE_PASS
ANDROID_KEY_PASSWORD=$KEY_PASS
EOF
chmod 600 "$KEYSTORE" "$B64" "$ENVFILE"

echo "Keystore criada:"
echo "  $KEYSTORE"
echo "  $B64"
echo "  $ENVFILE"
echo
echo "Próximos passos (GitHub → cleivaj/ulises → Settings → Secrets and variables → Actions):"
echo "  1. ANDROID_KEYSTORE_BASE64   = conteúdo de $B64"
echo "  2. ANDROID_KEYSTORE_PASSWORD = valor em $ENVFILE"
echo "  3. ANDROID_KEY_ALIAS         = valor em $ENVFILE"
echo "  4. ANDROID_KEY_PASSWORD      = valor em $ENVFILE"
echo
echo "Faz backup de $KEYSTORE e $ENVFILE — sem eles não consegues assinar atualizações."
