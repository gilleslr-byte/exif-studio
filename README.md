# EXIF Studio

Application web et de bureau React/TypeScript/Electron pour consulter et modifier les métadonnées EXIF des photos JPEG sans réencoder l’image.

## Fonctionnalités

- Affichage de toutes les balises EXIF standard reconnues dans les groupes Image, Appareil photo, GPS, Interopérabilité et Vignette.
- Champs absents clairement marqués, avec valeur suggérée en placeholder et ajout individuel sans écrire les autres balises dans le JPEG.
- Noms des balises en français, tri par clic sur les colonnes et filtres par champ, type, état et valeur, avec les opérateurs `>`, `<`, `>=`, `<=`, `=` et `!=`.
- Édition typée des textes, nombres, fractions, coordonnées GPS et valeurs binaires.
- Recherche et filtrage par groupe.
- Téléchargement d’un nouveau JPEG avec les EXIF réinsertés dans le fichier.
- Traitement entièrement local dans le navigateur : aucune photo n’est envoyée à un serveur.

## Préservation de l’image

L’application utilise `piexifjs`, qui manipule les segments du JPEG au lieu de décoder et de réencoder les pixels. Seuls les segments EXIF sont remplacés ; les autres segments et les données image restent inchangés.

Les tests vérifient cette propriété en comparant le JPEG avant et après suppression des segments EXIF. Ils vérifient également la conservation des balises binaires et GPS non modifiées.

## Utilisation

1. Lancez l’application avec `npm run dev`.
2. Sélectionnez ou déposez une photo `.jpg` ou `.jpeg`.
3. Modifiez les valeurs souhaitées. Pour un champ marqué **absent du fichier**, cliquez sur **Ajouter** ou modifiez directement sa valeur.
4. Cliquez sur **Enregistrer le JPEG** pour télécharger la photo avec les EXIF mis à jour.

Le fichier téléchargé peut remplacer la photo d’origine si vous souhaitez mettre à jour son fichier.

## Version Windows (EXE portable)

Pour générer un exécutable Windows portable avec Electron Builder :

```bash
npm run build:win
```

Le fichier produit est `release/EXIF Studio-Windows-0.1.0.exe`. Il peut être lancé sans installation. Dans la version de bureau, **Enregistrer le JPEG** ouvre une boîte de dialogue pour choisir l’emplacement du fichier.

L’exécutable n’est pas signé numériquement ; Windows SmartScreen peut donc demander une confirmation.

## Limites

- L’édition est disponible pour les fichiers JPEG.
- Les balises EXIF standard reconnues par `piexifjs` sont prises en charge. Les balises propriétaires ou non standard peuvent ne pas être préservées.
- Les formats PNG, WebP, HEIC et TIFF ne sont pas modifiables par cette application.

## Développement

```bash
npm install
npm run dev
npm test
npm run build
```
