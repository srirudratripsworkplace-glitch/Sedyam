# SEDYAM-MV Biologicals

React + TypeScript + Vite storefront and admin panel, with an Express REST API, MySQL 8 and Prisma.

## Run locally

1. Install dependencies with `npm.cmd install` in PowerShell.
2. Copy `.env.example` to `.env`, then set your MySQL connection string and a long random `JWT_SECRET`. Change the seed admin credentials before deployment.
3. Create the MySQL database named `sedyam`, then run `npm.cmd run db:generate`, `npm.cmd run db:migrate`, and `npm.cmd run db:seed`. The seed creates the administrator account only. Add and manage all catalogue products and product images through the admin panel.
4. In one terminal run `npm.cmd run server`; in another run `npm.cmd run dev`.
5. Open `http://localhost:5173`. Admin panel: `/admin/login`.

The seed account is configured through `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` (defaults are `admin@sedyam.in` and `SedyamAdmin123!`). Update these before using a public deployment. Product images are stored in the local `uploads/` directory; use persistent storage and HTTPS in production. Website and product enquiries use the official contact number +91 93818 50688.
