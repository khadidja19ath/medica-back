const mongoose = require("mongoose");

// Modèle Demande : demande de devis (panier) ou message de contact, envoyée à l'administrateur.
// Les lignes du devis conservent une COPIE du nom et du prix au moment de la demande.
const quoteSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["devis", "contact"], default: "devis" },
    // Utilisateur connecté (null si la demande est faite sans compte)
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: [true, "Le nom est obligatoire"], trim: true, maxlength: 100 },
    email: { type: String, required: [true, "L'e-mail est obligatoire"], trim: true, lowercase: true, maxlength: 150 },
    phone: { type: String, trim: true, default: "", maxlength: 30 },
    subject: { type: String, trim: true, default: "", maxlength: 150 },
    message: { type: String, required: [true, "Le message est obligatoire"], trim: true, maxlength: 1000 },
    items: [
      {
        _id: false,
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: String,
        price: Number,
        quantity: Number,
      },
    ],
    total: { type: Number, default: 0 },
    // "nouveau" => à traiter ; "traite" => l'admin a répondu
    status: { type: String, enum: ["nouveau", "traite"], default: "nouveau" },
  },
  { timestamps: true }
);

quoteSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model("Quote", quoteSchema);
