import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const archive = path.join(root, 'MV BIOLOGICALS.zip');
const stage = path.join(root, '.product-archive-stage');
const uploadRoot = path.join(root, 'uploads', 'catalogue');
const publicRoot = '/uploads/catalogue';
const db = new PrismaClient();
const fromUploadedFiles = process.env.CATALOGUE_IMPORT_FROM_UPLOADS === '1';

const items = [
  ['EM-1', 'CUSTOMERS', 'Bio-fertilizers', 'CUSTOMER PRODUCTS/BIO-FERTILIZERS/EM 1'],
  ['EM-2', 'CUSTOMERS', 'Bio-fertilizers', 'CUSTOMER PRODUCTS/BIO-FERTILIZERS/EM 2'],
  ['EM-3', 'CUSTOMERS', 'Bio Crop Protectors', 'CUSTOMER PRODUCTS/BIO CROP PROTECTORS/EM 3'],
  ['EM-4', 'CUSTOMERS', 'Bio Crop Protectors', 'CUSTOMER PRODUCTS/BIO CROP PROTECTORS/EM 4'],
  ['BBN', 'CUSTOMERS', 'Micro Nutrients', 'CUSTOMER PRODUCTS/MICRO NUTRIENTS'],
  ['MICROBIAL MEAL', 'CUSTOMERS', 'Bio Functional Plant Solutions', 'CUSTOMER PRODUCTS/BIO FUNCTIONAL PLANT SOLUTIONS/MICROBIAL MEAL'],
  ['SUKSHMA', 'CUSTOMERS', 'Bio-fertilizers', 'CUSTOMER PRODUCTS/BIO-FERTILIZERS/SUKSHMA'],
  ['C-RESERVE', 'CUSTOMERS', 'Bio-fertilizers', 'CUSTOMER PRODUCTS/BIO-FERTILIZERS/C RESERVE'],
  ['ELICITOR', 'CUSTOMERS', 'Bio Functional Plant Solutions', 'CUSTOMER PRODUCTS/BIO FUNCTIONAL PLANT SOLUTIONS/ELICITOR'],
  ['NEMAPHOBE', 'CUSTOMERS', 'Bio Crop Protectors', 'CUSTOMER PRODUCTS/BIO CROP PROTECTORS/NEMAPHOBE'],
  ['SEA RASA', 'B2B', 'MV Biologicals Exclusive Products', 'CUSTOMER PRODUCTS/BIO FUNCTIONAL PLANT SOLUTIONS/SEARASA'],
  ['SEA AMINE', 'B2B', 'MV Biologicals Exclusive Products', 'CUSTOMER PRODUCTS/BIO FUNCTIONAL PLANT SOLUTIONS/SEAAMINE'],
  ['NMK SHIELD OIL', 'B2B', 'MV Biologicals Exclusive Products', 'CUSTOMER PRODUCTS/HERBAL PRODUCTS'],
  ['VAM POWDER', 'B2B', 'MV Biologicals Exclusive Products', 'CUSTOMER PRODUCTS/BIO-FERTILIZERS/MYCHORRHIZA'],
  ['LAB', 'B2B', 'MV Biologicals Exclusive Products', 'CUSTOMER PRODUCTS/BIO CROP PROTECTORS/LAB'],
  ['ACTIVATE', 'B2B', 'MV Biologicals Exclusive Products', 'CUSTOMER PRODUCTS/BIO-FERTILIZERS/ACTIVATE'],
  ['PHOSPHO FIXER', 'RETAILERS', 'Nutrient Mobilizers', 'RETAIL PRODUCTS/PSB'],
  ['POTASH MOBILIZER', 'RETAILERS', 'Nutrient Mobilizers', 'RETAIL PRODUCTS/POTSH MOBILIZER'],
  ['PSF', 'RETAILERS', 'Nutrient Mobilizers', 'RETAIL PRODUCTS/PSF'],
  ['B-5T', 'RETAILERS', 'Bio-fertilizers & Inoculants', 'RETAIL PRODUCTS/B5T'],
  ['VAM LIQUID', 'RETAILERS', 'Bio-fertilizers & Inoculants', 'RETAIL PRODUCTS/VAM'],
  ['SIZE N SHINE', 'CUSTOMERS', 'Bio Functional Plant Solutions', 'CUSTOMER PRODUCTS/BIO FUNCTIONAL PLANT SOLUTIONS/SIZE N SHINE'],
];

function safeSlug(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'image';
}

async function walk(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(target));
    else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) files.push(target);
  }
  return files;
}

if (!fromUploadedFiles && !await fs.stat(archive).catch(() => null)) throw new Error(`Product archive not found: ${archive}`);
const extractionPaths = [...new Set(items.map(([, , , source]) => source))];
const copiedFiles = [];
const createdProducts = [];
try {
  if (!fromUploadedFiles) {
    await fs.rm(stage, { recursive: true, force: true });
    await fs.mkdir(stage, { recursive: true });
    execFileSync('tar', ['-xf', archive, '-C', stage, ...extractionPaths], { cwd: root, stdio: 'inherit' });
    await fs.mkdir(uploadRoot, { recursive: true });
  }

  const prepared = [];
  for (const [needle, channel, categoryName, source] of items) {
    let product = await db.product.findFirst({ where: { name: { contains: needle } }, include: { images: true } });
    if (!product && needle === 'SIZE N SHINE') {
      product = await db.product.create({ data: { name: 'SEDYAM Size N Shine – Bio-Enzyme Formulation', slug: `sedyam-size-n-shine-${Date.now().toString(36)}`, category: channel, division: 'SEDYAM Specialized Products', description: 'Bio-enzyme technology. Supports fruit size and weight, natural shine and quality, flowering and fruit setting.' }, include: { images: true } });
      createdProducts.push(product.id);
    }
    if (!product) throw new Error(`Product matching “${needle}” was not found in MySQL.`);
    const productFolderName = path.basename(source);
    const targetDirParts = [channel.toLowerCase(), safeSlug(categoryName), safeSlug(productFolderName)];
    const sourceFolder = fromUploadedFiles
      ? path.join(uploadRoot, ...targetDirParts)
      : path.join(stage, ...source.split('/'));
    let files = await walk(sourceFolder);
    if (!files.length) throw new Error(`No product images were found in ${source}.`);
    files.sort((a, b) => {
      const score = name => /back|detail|bacl/i.test(path.basename(name)) ? 1 : 0;
      return score(a) - score(b) || path.basename(a).localeCompare(path.basename(b));
    });
    const images = [];
    for (const [position, sourceFile] of files.entries()) {
      if (fromUploadedFiles) {
        const relative = path.relative(uploadRoot, sourceFile).split(path.sep);
        images.push({ path: `${publicRoot}/${relative.map(encodeURIComponent).join('/')}`, alt: `${product.name} product image`, position });
        continue;
      }
      const ext = path.extname(sourceFile).toLowerCase();
      const fileName = `${String(position + 1).padStart(2, '0')}-${safeSlug(path.basename(sourceFile, ext))}${ext}`;
      const relative = path.join(...targetDirParts, fileName);
      const target = path.join(uploadRoot, relative);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(sourceFile, target);
      copiedFiles.push(target);
      images.push({ path: `${publicRoot}/${relative.split(path.sep).map(encodeURIComponent).join('/')}`, alt: `${product.name} product image`, position });
    }
    prepared.push({ product, channel, categoryName, images });
  }

  await db.$transaction(async tx => {
    const categoryIds = new Map();
    for (const { channel, categoryName } of prepared) {
      const existing = await tx.productCategory.findUnique({ where: { name: categoryName } });
      if (existing && existing.channel !== channel) throw new Error(`Category “${categoryName}” belongs to a different channel.`);
      const record = existing || await tx.productCategory.create({ data: { name: categoryName, channel } });
      categoryIds.set(`${channel}:${categoryName}`, record.id);
    }
    for (const entry of prepared) {
      const previous = entry.product.images.filter(image => image.path.startsWith(`${publicRoot}/`));
      if (previous.length) await tx.productImage.deleteMany({ where: { id: { in: previous.map(image => image.id) } } });
      await tx.product.update({
        where: { id: entry.product.id },
        data: {
          category: entry.channel,
          categoryId: categoryIds.get(`${entry.channel}:${entry.categoryName}`),
          images: { create: entry.images },
        },
      });
    }
    const enzyme = await tx.product.findFirst({ where: { name: { contains: 'HAR-BEST' } } });
    if (enzyme) await tx.product.update({ where: { id: enzyme.id }, data: { categoryId: categoryIds.get('CUSTOMERS:Bio Functional Plant Solutions') } });
    for (const oldChannelLabel of ['Customers', 'B2B', 'Retailers']) {
      const oldCategory = await tx.productCategory.findUnique({ where: { name: oldChannelLabel } });
      if (oldCategory && !(await tx.product.count({ where: { categoryId: oldCategory.id } }))) await tx.productCategory.delete({ where: { id: oldCategory.id } });
    }
  });
  console.log(`Imported ${prepared.length} products and ${prepared.reduce((sum, item) => sum + item.images.length, 0)} images.`);
  for (const item of prepared) console.log(`${item.channel} / ${item.categoryName} / ${item.product.name}: ${item.images.length} images`);
} catch (error) {
  if (createdProducts.length) await db.product.deleteMany({ where: { id: { in: createdProducts } } }).catch(() => {});
  await Promise.all(copiedFiles.map(file => fs.unlink(file).catch(() => {})));
  throw error;
} finally {
  if (!fromUploadedFiles) await fs.rm(stage, { recursive: true, force: true });
  await db.$disconnect();
}
