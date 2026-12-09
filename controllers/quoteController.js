const mongoose = require("mongoose");
const Product = require("../models/Product");
const Quote = require("../models/Quote");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function invalidId(id, res) {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Identifiant de demande invalide" });
    return true;
  }
  return false;
}

// POST /api/quotes : envoyer une demande de devis (ou un message de contact)
// Accessible avec ou sans compte : si un JWT valide est envoyé, la demande est liée à l'utilisateur.
async function createQuote(req, res) {
  const body = req.body || {};
  const type = body.type === "contact" ? "contact" : "devis";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const errors = [];

  if (name.length < 2 || name.length > 100) errors.push("Le nom est obligatoire (2 à 100 caractères)");
  if (!EMAIL_REGEX.test(email)) errors.push("Une adresse e-mail valide est obligatoire");
  if (phone.length > 30) errors.push("Le téléphone est trop long (30 caractères maximum)");
  if (subject.length > 150) errors.push("Le sujet est trop long (150 caractères maximum)");
  if (message.length < 5 || message.length > 1000) errors.push("Le message est obligatoire (5 à 1000 caractères)");

  // Un devis doit contenir au moins un produit ; on regroupe les doublons
  const quantities = new Map();
  if (type === "devis") {
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0 || items.length > 50) {
      errors.push("Le devis doit contenir entre 1 et 50 produits");
    }
    for (const item of items) {
      const id = item && item.productId;
      const quantity = item && item.quantity;
      if (!mongoose.isValidObjectId(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        errors.push("Produit ou quantité invalide dans le devis");
        break;
      }
      quantities.set(String(id), (quantities.get(String(id)) || 0) + quantity);
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: "Données invalides", errors });
  }

  // Les noms et prix viennent de la base de données (on ne fait pas confiance au client)
  const items = [];
  let total = 0;
  if (type === "devis") {
    const products = await Product.find({ _id: { $in: [...quantities.keys()] } });
    if (products.length !== quantities.size) {
      return res.status(400).json({ success: false, message: "Un ou plusieurs produits n'existent plus" });
    }
    for (const product of products) {
      const quantity = quantities.get(product._id.toString());
      items.push({ product: product._id, name: product.name, price: product.price, quantity });
      total += product.price * quantity;
    }
  }

  const quote = await Quote.create({
    type, name, email, phone, subject, message, items, total,
    user: req.user ? req.user.id : null,
  });

  res.status(201).json({ success: true, message: "Demande envoyée avec succès", quote });
}

// GET /api/quotes : liste des demandes (admin)
async function getQuotes(_req, res) {
  const quotes = await Quote.find().sort({ createdAt: -1 });
  res.status(200).json({ success: true, count: quotes.length, quotes });
}

// PATCH /api/quotes/:id : changer le statut ("nouveau" / "traite") (admin)
async function updateQuoteStatus(req, res) {
  if (invalidId(req.params.id, res)) return;

  const status = req.body && req.body.status;
  if (!["nouveau", "traite"].includes(status)) {
    return res.status(400).json({ success: false, message: 'Statut invalide (valeurs possibles : "nouveau", "traite")' });
  }

  const quote = await Quote.findByIdAndUpdate(req.params.id, { status }, { returnDocument: "after" });
  if (!quote) return res.status(404).json({ success: false, message: "Demande introuvable" });

  res.status(200).json({ success: true, message: "Statut mis à jour", quote });
}

// DELETE /api/quotes/:id : supprimer une demande (admin)
async function deleteQuote(req, res) {
  if (invalidId(req.params.id, res)) return;

  const quote = await Quote.findByIdAndDelete(req.params.id);
  if (!quote) return res.status(404).json({ success: false, message: "Demande introuvable" });

  res.status(200).json({ success: true, message: "Demande supprimée" });
}

module.exports = { createQuote, getQuotes, updateQuoteStatus, deleteQuote };
