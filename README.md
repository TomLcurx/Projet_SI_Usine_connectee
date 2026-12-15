# SI Usine Connectée

Prototype open source de supervision industrielle : configuration d’automates et de variables Modbus, acquisition périodique, stockage MariaDB, visualisation des mesures et consultation de l’historique.

## Fonctionnalités

- Gestion des comptes et des rôles.
- Configuration des automates Modbus TCP et des variables à relever.
- Acquisition périodique et historisation horodatée dans MariaDB.
- Tableau de bord actualisé automatiquement, avec cartes, jauges et graphiques.
- Personnalisation des variables affichées, des types de bloc et de leurs tailles, dont un affichage dédié aux états booléens.
- Échelle verticale automatique ou manuelle pour chaque graphique, avec réglages conservés par compte.
- Consultation et export CSV de l’historique par période prédéfinie ou plage de dates et d’heures.
- Ajout et modification des automates et variables, avec fréquence d’acquisition, conversions et autorisation d’écriture (administrateur). Une variable peut être désactivée depuis son formulaire ou retirée de la configuration avec **Supprimer**. Le dialogue permet d’annuler, de garder les mesures dans **Historique** ou de les supprimer définitivement.
- Déploiement du frontend Nginx, du backend Node.js/Express et de MariaDB avec Docker Compose.

## Prérequis

- Docker Desktop (ou Docker Engine et le plugin Docker Compose).
- Un navigateur récent.
- Python 3 et PyModbus pour utiliser le simulateur.
- Un serveur web local, par exemple Live Server sur le port 5500, pour développer le frontend hors du conteneur Nginx.

## Configuration initiale

Pour une nouvelle installation, créez un fichier `.env` à côté de `docker-compose.yml`. Si une installation existe déjà, conservez sa configuration et son volume MariaDB.

```dotenv
MARIADB_ROOT_PASSWORD=remplacer_par_un_mot_de_passe_root
MARIADB_DATABASE=supervision
MARIADB_USER=supervision
MARIADB_PASSWORD=remplacer_par_un_mot_de_passe_application
DB_NAME=supervision
DB_USER=supervision
DB_PASSWORD=remplacer_par_un_mot_de_passe_application
SESSION_SECRET=remplacer_par_un_secret_de_session
ADMIN_CREATION_SECRET=remplacer_par_un_code_de_creation_admin
```

Utilisez les mêmes valeurs pour les paires `MARIADB_DATABASE` et `DB_NAME`, `MARIADB_USER` et `DB_USER`, `MARIADB_PASSWORD` et `DB_PASSWORD`. Docker Compose configure le backend pour joindre MariaDB sur `db:3306`.

Remplacez les valeurs d’exemple par des secrets longs et aléatoires propres à votre installation. Gardez le fichier `.env` hors de Git.

## Lancement avec Docker

À la racine du projet, démarrez Docker Desktop puis lancez :

```sh
docker compose config -q
docker compose up -d --build
docker compose ps
```

Attendez que le service `db` soit `healthy`. L’application est alors disponible aux adresses suivantes :

- Interface web : <http://localhost:8080>
- Vérification de l’API via Nginx : <http://localhost:8080/api/health>
- API directe pour le développement : <http://localhost:3000/api/health>

Créez un compte depuis le lien de création de profil. La création d’un administrateur nécessite le code défini par `ADMIN_CREATION_SECRET` dans le fichier `.env` à la racine. Le mot de passe de connexion est choisi lors de la création du profil.

Pour consulter les journaux :

```sh
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f db
```

## Essayer avec le simulateur Modbus

Avec Docker Desktop sur macOS, ouvrez un second terminal à la racine du dépôt et lancez le simulateur sur l’hôte. L’environnement virtuel reste en dehors du dépôt.

```sh
python3 -m venv "$HOME/.venvs/si-usine-connectee"
source "$HOME/.venvs/si-usine-connectee/bin/activate"
python -m pip install "pymodbus==3.16.1"
python automate.py
```

Gardez le terminal du simulateur ouvert. Dans **Gestion des automates**, ajoutez un automate actif avec l’adresse `host.docker.internal`, le port `5020` et l’identifiant d’unité `1`. Créez une variable active avec un intervalle de `2000 ms` et l’écriture désactivée.

| Mesure | Type de registre | Adresse | Type de donnée | Facteur | Unité |
| --- | --- | --- | --- | --- | --- |
| Température | Holding | 100 | uint16 | 0,1 | °C |
| Pression | Holding | 101 | uint16 | 0,1 | bar |
| Vitesse | Holding | 102 | uint16 | 1 | tr/min |
| État | Holding | 103 | uint16 | 1 | — |

Laissez l’offset à zéro. Ouvrez **Historique**, choisissez la variable et lancez une recherche pour vérifier que des mesures horodatées arrivent. Pour vérifier la reconnexion, arrêtez le simulateur avec `Ctrl+C`, relancez `python automate.py` et vérifiez que de nouvelles mesures apparaissent.

## Régler un graphique et exporter les mesures

1. Dans **Personnalisation**, créez un affichage de type **Graphique** pour la variable de test.
2. Dans **Tableau de bord**, ouvrez **Réglages** sur le graphique. Sélectionnez **Manuelle**, saisissez un minimum et un maximum, puis cliquez sur **Appliquer**. Le minimum doit être strictement inférieur au maximum.
3. Vérifiez le changement sans recharger la page, puis reconnectez-vous pour retrouver les bornes enregistrées sur votre compte. Le bouton **Rétablir l’échelle automatique** laisse les mesures déterminer les bornes.
4. Dans **Historique**, filtrez la variable par période ou par dates de début et de fin, puis exportez le résultat en CSV.

## Connecter un automate physique

Demandez les paramètres de la platine au responsable du labo. Le backend Docker doit pouvoir joindre l’adresse IP et le port Modbus TCP de l’automate. Sur un Mac, une fois connecté au réseau autorisé de la platine, vous pouvez tester le port avec `nc -vz -w 3 IP_AUTOMATE PORT_MODBUS`. Une connexion TCP réussie depuis le Mac confirme que le port est joignable depuis l’hôte. La lecture dans **Historique** confirme le fonctionnement depuis Docker.

Dans **Gestion des automates**, utilisez l’adresse réelle, le port et l’identifiant d’unité fournis. Ajoutez un registre connu d’après la table Modbus de la platine, avec l’écriture désactivée, et comparez la première valeur à celle de référence. Si le réseau de la platine est accessible uniquement depuis le PC du banc ou un serveur du labo, hébergez le backend sur une machine autorisée ayant cet accès.

## Accès depuis le réseau local

Récupérez l’adresse IP locale de l’ordinateur qui héberge Docker, puis ouvrez `http://ADRESSE_IP:8080` depuis l’autre poste. Autorisez le port TCP 8080 dans le pare-feu de l’hôte si nécessaire. Le frontend passe par Nginx, qui relaie les appels `/api/` au backend. Le port MariaDB 3306 n’est pas publié sur l’hôte.

## Développement frontend sans le conteneur Nginx

Lancez les services backend et db avec Docker Compose, puis servez le dossier `frontend` sur le port 5500 (par exemple avec Live Server). Le code frontend utilise alors l’API sur `127.0.0.1:3000`. Les autres origines de développement ne sont pas ajoutées automatiquement à la liste CORS du backend.

## Persistance et arrêt

Les données MariaDB sont conservées dans le volume nommé `mariadb_data`. Le script `database/init.sql` monté dans le conteneur s’exécute à la première initialisation d’un volume vierge. Le backend prépare aussi le schéma de personnalisation au démarrage.

Pour vérifier la persistance, relevez d’abord une mesure et réglez une échelle Y. Redémarrez ensuite les services et vérifiez l’historique et l’échelle après reconnexion.

```sh
docker compose restart
docker compose ps
docker compose logs --tail=100 db backend frontend
```

Pour arrêter les conteneurs en conservant la base :

```sh
docker compose stop
```

Pour les supprimer tout en gardant le volume :

```sh
docker compose down
```

Ne lancez pas `docker compose down -v` : cette option supprime aussi le volume de données. Avant toute migration du schéma, sauvegardez la base et exécutez une migration explicitement conçue pour la version en place ; ne rejouez pas `database/init.sql` sur une base existante.

## Mise à jour

Après avoir récupéré les changements du dépôt et vérifié les modifications locales :

```sh
docker compose up -d --build
docker compose ps
```

Cette commande reconstruit les services concernés. Elle ne demande pas la suppression du volume MariaDB.

## Documentation

Les documents PDF à la racine du dépôt détaillent chaque partie du projet : architecture (`01_architecture.pdf`), frontend (`02_frontend.pdf`), backend (`03_backend.pdf`), MariaDB (`04_mariadb.pdf`), Modbus (`05_modbus.pdf`) et Docker (`06_docker.pdf`).

## Technologies

HTML, CSS, JavaScript, Node.js 22, Express, Modbus TCP, MariaDB 11.4, Nginx, Docker et Docker Compose.
