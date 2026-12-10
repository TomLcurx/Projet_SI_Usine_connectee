# SI Usine Connectée

Prototype open source de supervision industrielle : configuration d’automates et de variables Modbus, acquisition périodique, stockage MariaDB, visualisation des mesures et consultation de l’historique.

## Fonctionnalités

- Gestion des comptes et des rôles.
- Configuration des automates Modbus TCP et des variables à relever.
- Acquisition périodique et historisation horodatée dans MariaDB.
- Tableau de bord actualisé automatiquement, avec cartes, jauges et graphiques.
- Personnalisation des variables affichées.
- Consultation et export CSV de l’historique par période prédéfinie ou plage de dates et d’heures.
- Ajout et modification des automates et variables, avec fréquence d’acquisition, conversions et autorisation d’écriture (administrateur). Une variable peut être désactivée sans supprimer ses mesures.
- Déploiement du frontend Nginx, du backend Node.js/Express et de MariaDB avec Docker Compose.

## Prérequis

- Docker Desktop (ou Docker Engine et le plugin Docker Compose).
- Un navigateur récent.
- Pour le mode développement sans Docker : Node.js et un serveur web local, par exemple Live Server sur le port 5500.

## Configuration initiale

À la racine du dépôt, créez un fichier `.env` à partir du fichier `backend/.env.example`, puis placez-le à la racine du projet.

Adaptez les variables suivantes à votre installation :

- `MARIADB_ROOT_PASSWORD` : mot de passe administrateur MariaDB.
- `MARIADB_DATABASE` : nom de la base de données.
- `MARIADB_USER` et `MARIADB_PASSWORD` : compte MariaDB utilisé par l'application.
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` et `DB_NAME` : paramètres de connexion du backend à MariaDB.
- `SESSION_SECRET` : secret utilisé pour sécuriser les sessions.
- `ADMIN_CREATION_SECRET` : code secret nécessaire à la création d'un compte administrateur.

Les secrets doivent être longs, aléatoires et propres à chaque installation. Ne publiez jamais le fichier `.env` et vérifiez qu'il est bien exclu du dépôt Git.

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

Créez un compte depuis le lien de création de profil. La création d’un administrateur nécessite le code défini par `ADMIN_CREATION_SECRET` dans `backend/.env`.

Pour consulter les journaux :

```sh
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f db
```

## Accès depuis le réseau local

Récupérez l’adresse IP locale de l’ordinateur qui héberge Docker, puis ouvrez `http://ADRESSE_IP:8080` depuis l’autre poste. Autorisez le port TCP 8080 dans le pare-feu de l’hôte si nécessaire. Le frontend passe par Nginx, qui relaie les appels `/api/` au backend. Le port MariaDB 3306 n’est pas publié sur l’hôte.

## Développement frontend sans le conteneur Nginx

Lancez les services backend et db avec Docker Compose, puis servez le dossier `frontend` sur le port 5500 (par exemple avec Live Server). Le code frontend utilise alors l’API sur `127.0.0.1:3000`. Les autres origines de développement ne sont pas ajoutées automatiquement à la liste CORS du backend.

## Persistance et arrêt

Les données MariaDB sont conservées dans le volume nommé `mariadb_data`. Les scripts de `database/` montés dans le conteneur ne s’exécutent qu’à la première initialisation d’un volume vierge.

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

## Technologies

HTML, CSS, JavaScript, Node.js 22, Express, Modbus TCP, MariaDB 11.4, Nginx, Docker et Docker Compose.
