import type { LocalizedContent } from "../types";

export const compress: LocalizedContent = {
  fr: {
    nav: "Compresser un PDF",
    metaTitle: "Compresser un PDF, réduire sa taille en ligne | Glyph",
    metaDescription:
      "Réduis la taille d'un PDF en 3 niveaux, du sans perte au plus léger pour l'e-mail. Le texte reste net et cherchable. Gratuit, sans compte, sans filigrane.",
    eyebrow: "Gratuit · sans compte",
    h1: "Compresser un PDF, sans abîmer le texte",
    intro:
      "Un PDF trop lourd pour un e-mail ou un formulaire en ligne ? Choisis un niveau : Glyph réduit les images trop lourdes et nettoie le fichier. Le texte, les polices et les dessins vectoriels ne sont pas touchés.",
    widget: "compress",
    sections: [
      {
        h2: "Comment compresser un PDF",
        blocks: [
          {
            steps: [
              "Dépose ton PDF ci-dessus, ou choisis-le sur ton appareil.",
              "Choisis un niveau : Léger, Recommandé ou Fort.",
              "Clique sur **Compresser** : Glyph affiche la taille avant et après.",
              "Télécharge le PDF compressé, ou essaie un autre niveau sur le même fichier.",
            ],
          },
        ],
      },
      {
        h2: "Les trois niveaux",
        blocks: [
          {
            list: [
              "**Léger** : sans perte. Le fichier est nettoyé (objets inutiles, anciennes versions) et recompressé ; les images ne bougent pas. Utile pour un PDF modifié plusieurs fois.",
              "**Recommandé** : les images de haute résolution passent à environ 150 dpi, avec une compression JPEG de bonne qualité. La différence ne se voit pas à l'écran, ni à l'impression courante.",
              "**Fort** : les images passent à environ 75 dpi, plus compressées. Le plus léger, idéal pour un envoi par e-mail ; la perte se voit en zoomant sur une photo.",
            ],
          },
          {
            p: "Quel que soit le niveau, le **texte reste du vrai texte**, net à tout zoom et cherchable, et les images en noir et blanc des documents scannés, qui portent souvent leur texte, ne sont pas dégradées. Si le PDF ne peut pas être réduit à ce niveau, Glyph te le dit et tu gardes ton fichier tel quel.",
          },
        ],
      },
      {
        h2: "Pourquoi un PDF est lourd",
        blocks: [
          {
            p: "Presque toujours à cause des images : photos, scans faits en haute résolution, logos enregistrés en très grand. Un PDF qui ne contient que du texte est déjà léger, et la compression y gagne peu. Pour un scan fait en haute résolution (300 dpi), le niveau Recommandé peut diviser la taille par 3 ; un scan déjà en basse résolution gagne peu.",
          },
        ],
      },
      {
        h2: "Où va ton fichier ?",
        blocks: [
          {
            p: "Ton PDF est envoyé en HTTPS au serveur de Glyph, compressé **en mémoire**, sans rien écrire sur disque, et renvoyé aussitôt. Rien n'est conservé. Voir la [politique de confidentialité](@privacy).",
          },
        ],
      },
      {
        h2: "Les limites",
        blocks: [
          {
            list: [
              "20 Mo au plus par fichier.",
              "Les PDF protégés par mot de passe ne sont pas pris en charge : retire d'abord le mot de passe.",
              "Un PDF très lourd en photos peut dépasser le temps de traitement : essaie le niveau Fort, ou [fusionne](@merge) seulement les pages utiles.",
            ],
          },
        ],
      },
    ],
    faq: [
      {
        q: "La compression fait-elle perdre de la qualité ?",
        a: "Le niveau Léger, non. Le niveau Recommandé réduit les images, sans différence visible à l'écran. Le niveau Fort se voit en zoomant sur une photo. Le texte n'est jamais touché.",
      },
      {
        q: "Le texte reste-t-il sélectionnable ?",
        a: "Oui : seules les images sont recompressées. Le texte reste du texte, cherchable et copiable, et le PDF compressé peut encore être modifié dans l'éditeur.",
      },
      {
        q: "Est-ce gratuit ?",
        a: "Oui, sans compte, sans publicité et sans filigrane.",
      },
    ],
    related: ["merge", "imagesToPdf", "editText"],
  },
  en: {
    nav: "Compress a PDF",
    metaTitle: "Compress a PDF, reduce its size online | Glyph",
    metaDescription:
      "Make a PDF smaller in 3 levels, from lossless to the smallest for email. Text stays sharp and searchable. Free, no account, no watermark.",
    eyebrow: "Free · no account",
    h1: "Compress a PDF without damaging the text",
    intro:
      "A PDF too heavy for an email or an online form? Pick a level: Glyph shrinks the oversized images and cleans up the file. Text, fonts and vector drawings are left untouched.",
    widget: "compress",
    sections: [
      {
        h2: "How to compress a PDF",
        blocks: [
          {
            steps: [
              "Drop your PDF above, or pick it from your device.",
              "Pick a level: Light, Recommended or Strong.",
              "Click **Compress**: Glyph shows the size before and after.",
              "Download the compressed PDF, or try another level on the same file.",
            ],
          },
        ],
      },
      {
        h2: "The three levels",
        blocks: [
          {
            list: [
              "**Light**: lossless. The file is cleaned up (unused objects, older versions) and recompressed; images stay as they are. Useful for a PDF edited several times.",
              "**Recommended**: high-resolution images go down to about 150 dpi, with good-quality JPEG compression. The difference doesn't show on screen or in everyday printing.",
              "**Strong**: images go down to about 75 dpi, more compressed. The smallest, ideal for email; the loss shows when you zoom into a photo.",
            ],
          },
          {
            p: "Whatever the level, **text stays real text**, sharp at any zoom and searchable, and the black-and-white images of scanned documents, which often carry their text, aren't degraded. If the PDF can't be made smaller at that level, Glyph tells you and you keep your file as it is.",
          },
        ],
      },
      {
        h2: "Why a PDF is heavy",
        blocks: [
          {
            p: "Almost always because of images: photos, scans made at high resolution, logos saved very large. A PDF that only holds text is already small, and compression gains little there. For a scan made at high resolution (300 dpi), the Recommended level can divide the size by 3; a scan already at low resolution gains little.",
          },
        ],
      },
      {
        h2: "Where does your file go?",
        blocks: [
          {
            p: "Your PDF is sent over HTTPS to Glyph's server, compressed **in memory**, without writing anything to disk, and sent straight back. Nothing is kept. See the [privacy policy](@privacy).",
          },
        ],
      },
      {
        h2: "The limits",
        blocks: [
          {
            list: [
              "20 MB at most per file.",
              "Password-protected PDFs aren't supported: remove the password first.",
              "A PDF very heavy in photos may exceed the processing time: try the Strong level, or [merge](@merge) only the pages you need.",
            ],
          },
        ],
      },
    ],
    faq: [
      {
        q: "Does compression lose quality?",
        a: "The Light level doesn't. The Recommended level shrinks images, with no visible difference on screen. The Strong level shows when you zoom into a photo. Text is never touched.",
      },
      {
        q: "Does the text stay selectable?",
        a: "Yes: only images are recompressed. Text stays text, searchable and copyable, and the compressed PDF can still be edited in the editor.",
      },
      {
        q: "Is it free?",
        a: "Yes, with no account, no ads and no watermark.",
      },
    ],
    related: ["merge", "imagesToPdf", "editText"],
  },
};
