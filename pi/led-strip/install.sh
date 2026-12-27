#!/usr/bin/env bash
# Installa il servizio sul Raspberry. Dalla cartella led-strip:  sudo bash install.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Avvialo con: sudo bash install.sh"; exit 1; }
cd "$(dirname "$0")"

apt-get update
apt-get install -y python3-venv python3-dev gcc avahi-daemon

install -d /opt/pianpiano-leds
install -m 644 pianpiano_leds.py /opt/pianpiano-leds/
[ -d /opt/pianpiano-leds/venv ] || python3 -m venv /opt/pianpiano-leds/venv
/opt/pianpiano-leds/venv/bin/pip install websockets rpi_ws281x

# Il GPIO18 usa lo stesso circuito dell'audio interno: va spento, altrimenti i LED sfarfallano.
CONFIG=/boot/firmware/config.txt
[ -f "$CONFIG" ] || CONFIG=/boot/config.txt
REBOOT=no
if grep -q '^dtparam=audio=on' "$CONFIG"; then
  cp "$CONFIG" "$CONFIG.pianpiano-backup"
  sed -i 's/^dtparam=audio=on/dtparam=audio=off/' "$CONFIG"
  REBOOT=yes
fi

# Codice che l'app deve presentare: creato una volta sola, resta lo stesso alle installazioni successive.
CODE_FILE=/etc/pianpiano-leds.env
if [ ! -f "$CODE_FILE" ]; then
  ( umask 077; echo "PIANPIANO_LEDS_CODE=$(shuf -i 100000-999999 -n 1)" > "$CODE_FILE" )
fi
chmod 600 "$CODE_FILE"

cat > /etc/systemd/system/pianpiano-leds.service <<'UNIT'
[Unit]
Description=Striscia LED di PianPiano
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=-/etc/pianpiano-leds.env
ExecStart=/opt/pianpiano-leds/venv/bin/python /opt/pianpiano-leds/pianpiano_leds.py
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable pianpiano-leds
systemctl restart pianpiano-leds

echo
echo "Fatto. Indirizzo da scrivere in PianPiano: $(hostname).local"
echo "In alternativa, l'indirizzo IP: $(hostname -I | cut -d' ' -f1)"
echo "Codice da scrivere in PianPiano: $(cut -d= -f2 "$CODE_FILE")"
echo "(per cambiarlo: sudo nano $CODE_FILE, poi sudo systemctl restart pianpiano-leds)"
[ "$REBOOT" = no ] || echo "Riavvia ora il Raspberry: sudo reboot"
