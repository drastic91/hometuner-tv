// Edit these for your home network.
var GUIDE_URL = 'http://YOUR-SERVER-IP/hometuner/guide_hdhomerun.json';
var HDHR = 'YOUR-HDHOMERUN-IP';
// This device's own address is read automatically.
var TV_IP = window.Android ? Android.ip() : '';
var DEVICE_NAMES = {};
if (TV_IP) DEVICE_NAMES[TV_IP] = 'This TV';
// Optional friendlier channel names, by channel number. Example: { '2.1': 'My Channel' }
var CHANNEL_NAMES = {};
// Optional: address of an XMLTV file with Philo listings. Leave '' to turn Philo off.
// This project does not create that file.
var PHILO_URL = '';
var PHILO_APP = 'philo';
