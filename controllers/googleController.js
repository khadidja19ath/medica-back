const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const verifyGoogleToken = require("../utils/googleOAuth");
const { signToken } = require("./authController");

const DEVICE_CODE_URL = "https://oauth2.googleapis.com/device/code";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function googleConfigured() {
  return Boolean(process.env.GOOGLE_DEVICE_CLIENT_ID && process.env.GOOGLE_DEVICE_CLIENT_SECRET);
}

// Appel POST (formulaire) vers Google ; renvoie { status, data }
async function postForm(url, params) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

// POST /api/auth/google/device/start
// Étape 1 : demande à Google un code utilisateur (à saisir sur google.com/device) et un device_code.
// Le secret du client reste sur le serveur : l'application mobile ne le voit jamais.
async function googleDeviceStart(_req, res) {
  if (!googleConfigured()) {
    return res.status(503).json({ success: false, message: "La connexion Google n'est pas configurée sur le serveur" });
  }

  let result;
  try {
    result = await postForm(DEVICE_CODE_URL, {
      client_id: process.env.GOOGLE_DEVICE_CLIENT_ID,
      scope: "openid email profile",
    });
  } catch {
    return res.status(502).json({ success: false, message: "Impossible de joindre Google" });
  }

  const { data } = result;
  if (!data.device_code || !data.user_code) {
    return res.status(502).json({ success: false, message: "Google a refusé la demande de connexion" });
  }

  res.status(200).json({
    success: true,
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUrl: data.verification_url || "https://www.google.com/device",
    expiresIn: data.expires_in || 1800,
    interval: data.interval || 5,
  });
}

// POST /api/auth/google/device/poll  { deviceCode }
// Étape 2 : l'application interroge régulièrement. Tant que l'utilisateur n'a pas validé => 202 { pending: true }.
// Une fois validé : on vérifie l'id_token, on retrouve (ou crée) le compte et on renvoie NOTRE JWT.
async function googleDevicePoll(req, res) {
  if (!googleConfigured()) {
    return res.status(503).json({ success: false, message: "La connexion Google n'est pas configurée sur le serveur" });
  }

  const deviceCode = req.body && req.body.deviceCode;
  if (typeof deviceCode !== "string" || deviceCode.length < 10 || deviceCode.length > 500) {
    return res.status(400).json({ success: false, message: "Code d'appareil manquant ou invalide" });
  }

  let result;
  try {
    result = await postForm(TOKEN_URL, {
      client_id: process.env.GOOGLE_DEVICE_CLIENT_ID,
      client_secret: process.env.GOOGLE_DEVICE_CLIENT_SECRET,
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
  } catch {
    return res.status(502).json({ success: false, message: "Impossible de joindre Google" });
  }

  const { data } = result;

  // L'utilisateur n'a pas encore validé dans son navigateur
  if (data.error === "authorization_pending") return res.status(202).json({ success: true, pending: true });
  if (data.error === "slow_down") return res.status(202).json({ success: true, pending: true, slowDown: true });
  if (data.error === "access_denied") {
    return res.status(403).json({ success: false, message: "Connexion Google refusée par l'utilisateur" });
  }
  if (data.error || !data.id_token) {
    return res.status(400).json({ success: false, message: "Code expiré ou invalide, recommencez la connexion Google" });
  }

  // id_token reçu directement de Google : on contrôle l'audience et l'e-mail vérifié (tokeninfo)
  const googleUser = await verifyGoogleToken(data.id_token);
  if (!googleUser) {
    return res.status(401).json({ success: false, message: "Compte Google non valide (e-mail non vérifié)" });
  }

  // Compte existant => on le réutilise (rôle conservé) ; sinon création d'un compte "user"
  let user = await User.findOne({ email: googleUser.email });
  if (!user) {
    // Mot de passe aléatoire inconnu de tous : ce compte se connecte uniquement via Google
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
    user = await User.create({ name: googleUser.name, email: googleUser.email, passwordHash });
  }

  res.status(200).json({ success: true, token: signToken(user), user });
}

module.exports = { googleDeviceStart, googleDevicePoll };
