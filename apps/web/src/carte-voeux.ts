// L'image des vœux à partager : la bannière redessinée dans l'appareil, sans rien envoyer au serveur.
export interface CarteVoeux {
  emojis: string;
  voeu: string;
  verset: string;
  reference: string;
  annonce: string;
}

const LARGEUR = 1080;
const MARGE = 50;
const POLICE = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function lignes(c: CanvasRenderingContext2D, texte: string, max: number) {
  const sortie: string[] = [];
  for (const paragraphe of texte.split("\n")) {
    let ligne = "";
    for (const mot of paragraphe.split(" ")) {
      const essai = ligne ? `${ligne} ${mot}` : mot;
      if (ligne && c.measureText(essai).width > max) {
        sortie.push(ligne);
        ligne = mot;
      } else ligne = essai;
    }
    sortie.push(ligne);
  }
  return sortie;
}

async function chargerDessin(svg: SVGSVGElement) {
  const copie = svg.cloneNode(true) as SVGSVGElement;
  copie.removeAttribute("class");
  copie.setAttribute("width", "256");
  copie.setAttribute("height", "256");
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copie))}`;
  await image.decode();
  return image;
}

/** Les couleurs viennent de la bannière affichée (fete.css) : l'image ne peut pas s'en écarter. */
export async function dessinerVoeux(banniere: HTMLElement, contenu: CarteVoeux): Promise<File> {
  const style = getComputedStyle(banniere);
  const couleur = (nom: string) => style.getPropertyValue(nom).trim();
  const dessin = await chargerDessin(banniere.querySelector("svg")!);

  const toile = document.createElement("canvas");
  const c = toile.getContext("2d")!;
  const centre = LARGEUR / 2;
  const utile = LARGEUR - 4 * MARGE;

  // Deux passes : la première mesure la hauteur, la seconde peint.
  function composer(peindre: boolean) {
    let y = MARGE + 60;
    const ecrire = (texte: string, taille: number, graisse: number, teinte: string | CanvasGradient, max = utile, x = centre) => {
      c.font = `${graisse} ${taille}px ${POLICE}`;
      c.textAlign = "center";
      c.textBaseline = "top";
      for (const ligne of lignes(c, texte, max)) {
        if (peindre) {
          c.fillStyle = teinte;
          c.fillText(ligne, x, y);
        }
        y += taille * 1.3;
      }
    };

    ecrire(contenu.emojis, 76, 400, "#fff");
    y += 30;

    // Le dessin à gauche du vœu, comme à l'écran.
    const taille = 190;
    c.font = `900 88px ${POLICE}`;
    const titre = lignes(c, contenu.voeu, utile - taille - 40);
    const largeurTitre = Math.max(...titre.map((l) => c.measureText(l).width));
    const gauche = centre - (taille + 40 + largeurTitre) / 2;
    const hauteurTitre = titre.length * 88 * 1.3;
    const bloc = Math.max(taille, hauteurTitre);
    const degrade = c.createLinearGradient(gauche + taille, 0, gauche + taille + 40 + largeurTitre, 0);
    degrade.addColorStop(0, couleur("--teinte-1"));
    degrade.addColorStop(0.5, couleur("--teinte-2"));
    degrade.addColorStop(1, couleur("--teinte-3"));
    const debut = y;
    if (peindre) c.drawImage(dessin, gauche, debut + (bloc - taille) / 2, taille, taille);
    y = debut + (bloc - hauteurTitre) / 2;
    ecrire(titre.join("\n"), 88, 900, degrade, utile, gauche + taille + 40 + largeurTitre / 2);
    y = debut + bloc + 40;

    ecrire(`«\u00a0${contenu.verset}\u00a0»`, 46, 400, couleur("--color-creme"));
    ecrire(`📖 ${contenu.reference}`, 46, 700, couleur("--color-or-clair"));

    if (contenu.annonce) {
      y += 30;
      c.font = `600 42px ${POLICE}`;
      const hauteur = lignes(c, `📣 ${contenu.annonce}`, utile - 60).length * 42 * 1.3 + 40;
      if (peindre) {
        c.fillStyle = couleur("--color-case");
        c.beginPath();
        c.roundRect(2 * MARGE, y, utile, hauteur, 28);
        c.fill();
      }
      y += 20;
      ecrire(`📣 ${contenu.annonce}`, 42, 600, couleur("--color-creme"), utile - 60);
      y += 20;
    }

    y += 50;
    ecrire("📖 Quiz biblique", 50, 900, couleur("--color-or"));
    ecrire(window.location.host, 34, 400, couleur("--color-creme"));
    return Math.ceil(y + 30 + MARGE);
  }

  toile.width = LARGEUR;
  toile.height = composer(false);
  c.fillStyle = couleur("--color-nuit");
  c.fillRect(0, 0, toile.width, toile.height);
  const fond = c.createLinearGradient(MARGE, MARGE, LARGEUR - MARGE, toile.height - MARGE);
  fond.addColorStop(0, couleur("--fond-1"));
  fond.addColorStop(1, couleur("--fond-2"));
  c.fillStyle = fond;
  c.strokeStyle = couleur("--bord-fete");
  c.lineWidth = 7;
  c.beginPath();
  c.roundRect(MARGE, MARGE, LARGEUR - 2 * MARGE, toile.height - 2 * MARGE, 48);
  c.fill();
  c.stroke();
  composer(true);

  const blob = await new Promise<Blob>((ok, echec) => toile.toBlob((b) => (b ? ok(b) : echec(new Error("Image impossible à créer."))), "image/png"));
  return new File([blob], "voeux-quiz-biblique.png", { type: "image/png" });
}
