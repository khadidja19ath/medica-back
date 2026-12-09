const express = require("express");
const { googleDeviceStart, googleDevicePoll } = require("../controllers/googleController");

const router = express.Router();

// Connexion Google de l'application mobile (flux OAuth 2.0 "appareil à saisie limitée")
router.post("/device/start", googleDeviceStart);
router.post("/device/poll", googleDevicePoll);

module.exports = router;
