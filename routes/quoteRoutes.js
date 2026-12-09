const express = require("express");
const { createQuote, getQuotes, updateQuoteStatus, deleteQuote } = require("../controllers/quoteController");
const { protect, adminOnly, optionalAuth } = require("../middleware/auth");
const { quoteLimiter } = require("../middleware/rateLimiter");

const router = express.Router();

// Envoi d'une demande : avec ou sans compte (limité pour éviter le spam)
router.post("/", quoteLimiter, optionalAuth, createQuote);

// Gestion des demandes : administrateur uniquement
router.get("/", protect, adminOnly, getQuotes);
router.patch("/:id", protect, adminOnly, updateQuoteStatus);
router.delete("/:id", protect, adminOnly, deleteQuote);

module.exports = router;
