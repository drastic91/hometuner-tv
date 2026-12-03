# HomeTuner TV

A live TV app for LG webOS and Google TV that plays antenna channels from an HDHomeRun tuner,
with a home screen, program guide, search, favorites, reminders and a tuner signal screen.

## What you need
- An HDHomeRun tuner on your home network (built with a FLEX 4K)
- An LG TV with Developer Mode, or a Google TV device with debugging turned on
- An always-on computer or NAS with Python 3 and a web server, for the guide
- Guide data from SiliconDust's XMLTV service. It may require their paid guide/DVR subscription.

## 1. Set up the guide
1. Copy the `guide` folder into your web server's folder, for example as `hometuner`.
2. Put your tuner's IP address in `daily.sh`, then run `sh daily.sh`.
3. Check `update.log`, and open `http://YOUR-SERVER-IP/hometuner/guide_hdhomerun.json` in a browser.
4. Schedule `daily.sh` to run once a day.

## 2. Configure the app
Edit `config.js`:
- LG: `webos-app/app/config.js`
- Google TV: `androidtv-app/app/src/main/assets/config.js`

## 3. Install
LG (requires the webOS CLI), from the `webos-app` folder:

    ares-package app
    ares-install --device tv com.example.hometunertv_1.0.0_all.ipk
    ares-launch --device tv com.example.hometunertv

Google TV: open `androidtv-app` in Android Studio, connect with `adb connect DEVICE-IP:5555`, and press Run.

## Remote
Watching: Up/Down change channel, Left last channel, OK guide, Back home.

## Known limits
- Reminders appear only while the app is open.
- On LG, sound may be quieter than other apps.
- Philo support is optional and off by default. It only opens the Philo app; it cannot pick a channel.

## Disclaimer
An independent hobby project, not affiliated with or endorsed by LG, Google, SiliconDust or Philo.
All trademarks belong to their owners. You are responsible for following the terms of any guide
or streaming service you use.

## License
MIT. See `LICENSE`.
