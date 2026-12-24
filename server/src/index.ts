import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { PrismaClient, Category, EnquiryStatus } from '@prisma/client';
import { readProductWorkbook } from './xlsx.js';

const app = express(); const prisma = new PrismaClient();
const port = Number(process.env.PORT || 4000); const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET is required. Copy .env.example to .env and set a secret.');
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true })); app.use(express.json({ limit: '2mb' })); app.use(cookieParser());
const uploadDir = path.resolve(process.cwd(), 'uploads'); fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({ destination: uploadDir, filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random()*1e9)}${path.extname(file.originalname).toLowerCase()}`) });
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 10 }, fileFilter: (_req, file, cb) => ['image/jpeg','image/png','image/webp'].includes(file.mimetype) ? cb(null, true) : cb(new Error('Only JPEG, PNG and WebP images are accepted')) });
const workbookUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, file.originalname.toLowerCase().endsWith('.xlsx')) });
app.use('/uploads', express.static(uploadDir));
type AuthedRequest = express.Request & { adminId?: number };
function requireAdmin(req: AuthedRequest, res: express.Response, next: express.NextFunction) { try { const token = req.cookies.sedyam_admin; if (!token) throw new Error('Missing token'); const payload = jwt.verify(token, secret!) as { id: number }; req.adminId = payload.id; next(); } catch { res.status(401).json({ error: 'Authentication required' }); } }
function parseCategory(value: unknown): Category | null { return typeof value === 'string' && Object.values(Category).includes(value as Category) ? value as Category : null; }
function slugify(value: string) { return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `product-${Date.now()}`; }
function uploadedPath(file: Express.Multer.File) { return `/uploads/${file.filename}`; }
function uploadedFilePath(publicPath: string) { const relative=decodeURIComponent(publicPath.slice('/uploads/'.length));const resolved=path.resolve(uploadDir,relative);if(resolved!==uploadDir&&!resolved.startsWith(uploadDir+path.sep))throw new Error('Invalid uploaded file path');return resolved; }
function imageFiles(value: unknown): Express.Multer.File[] { return Array.isArray(value) ? value as Express.Multer.File[] : []; }
function productImages(product: { id: number; name: string; image: string | null; image2: string | null; images: { id: number; path: string; alt: string | null; position: number }[] }) {
  const legacy: { id: number; path: string; alt: string; position: number }[] = [];
  if (product.image) legacy.push({ id: -1, path: product.image, alt: product.name, position: -2 });
  if (product.image2) legacy.push({ id: -2, path: product.image2, alt: product.name, position: -1 });
  return [...legacy, ...product.images].filter(image => {
    if (!image.path.startsWith('/uploads/')) return true;
    try { return fs.existsSync(uploadedFilePath(image.path)); } catch { return false; }
  });
}
function productResponse<T extends { id: number; name: string; image: string | null; image2: string | null; images: { id: number; path: string; alt: string | null; position: number }[] }>(product: T) {
  const images = productImages(product);
  return { ...product, image: images.find(image => image.id === -1)?.path ?? null, image2: images.find(image => image.id === -2)?.path ?? null, images };
}
function parseMoney(value: unknown) { if (value === '' || value === null || value === undefined) return null; const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : undefined; }
async function verifyUploadedImages(req: express.Request, res: express.Response, next: express.NextFunction) { const files=imageFiles(req.files);try{for(const file of files){const handle=await fs.promises.open(file.path,'r');const header=Buffer.alloc(12);try{await handle.read(header,0,12,0);}finally{await handle.close();}const jpeg=header[0]===0xff&&header[1]===0xd8&&header[2]===0xff;const png=header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));const webp=header.toString('ascii',0,4)==='RIFF'&&header.toString('ascii',8,12)==='WEBP';if(!jpeg&&!png&&!webp)throw new Error('An uploaded file is not a valid JPEG, PNG or WebP image');}next();}catch(error){await Promise.all(files.map(file=>fs.promises.unlink(file.path).catch(()=>{})));res.status(400).json({error:error instanceof Error?error.message:'Image validation failed'});} }
async function productPayload(id: number) {
  const product = await prisma.product.findUnique({ where: { id }, include: { images: { orderBy: [{ position: 'asc' }, { id: 'asc' }] }, variants: { orderBy: { id: 'asc' } }, productCategory: true } });
  if (!product) return null;
  return productResponse(product);
}

app.get('/api/categories', async (_req,res) => res.json(await prisma.productCategory.findMany({ orderBy: { name: 'asc' } })));
app.get('/api/admin/categories', requireAdmin, async (_req,res) => res.json(await prisma.productCategory.findMany({ orderBy: { name: 'asc' } })));
app.post('/api/admin/categories', requireAdmin, async (req,res) => { const name=String(req.body.name||'').trim().slice(0,120);const channel=parseCategory(req.body.channel);if(!name||!channel)return res.status(400).json({error:'Category name and channel are required'});try{res.status(201).json(await prisma.productCategory.create({data:{name,channel}}));}catch(error:any){if(error?.code==='P2002')return res.status(409).json({error:'A category with this name already exists'});throw error;} });
app.put('/api/admin/categories/:id', requireAdmin, async (req,res) => { const id=Number(req.params.id),name=String(req.body.name||'').trim().slice(0,120),channel=parseCategory(req.body.channel);if(!Number.isInteger(id)||id<1||!name||!channel)return res.status(400).json({error:'Category name and channel are required'});try{res.json(await prisma.productCategory.update({where:{id},data:{name,channel}}));}catch(error:any){if(error?.code==='P2002')return res.status(409).json({error:'A category with this name already exists'});if(error?.code==='P2025')return res.status(404).json({error:'Category not found'});throw error;} });
app.delete('/api/admin/categories/:id', requireAdmin, async (req,res) => { const id=Number(req.params.id);if(!Number.isInteger(id)||id<1)return res.status(400).json({error:'Invalid category'});const n=await prisma.product.count({where:{categoryId:id}});if(n)return res.status(409).json({error:'Move products out of this category before deleting it'});try{await prisma.productCategory.delete({where:{id}});res.json({deleted:true});}catch(error:any){if(error?.code==='P2025')return res.status(404).json({error:'Category not found'});throw error;} });

app.get('/api/health', (_req,res)=>res.json({ ok: true }));
const sendSitemap = async (_req: express.Request,res: express.Response,next: express.NextFunction) => {
  try {
    const products = await prisma.product.findMany({
      where: { visible: true },
      select: { id: true, updatedAt: true, subcategory: true, division: true, category: true, productCategory: { select: { name: true } } },
      orderBy: { id: 'asc' },
    });
    const xml = (value: string) => value.replace(/[<>&'\"]/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[character]!);
    const urls = new Map<string, string | undefined>([['https://mvbiologicals.com/', undefined]]);
    for (const product of products) {
      urls.set(`https://mvbiologicals.com/products/${product.id}`, product.updatedAt.toISOString());
      const subcategory = (product.productCategory?.name || product.subcategory || product.division || 'Other products').trim();
      if (subcategory) {
        const location = `https://mvbiologicals.com/products/subcategory/${product.category.toLowerCase()}/${encodeURIComponent(subcategory)}`;
        const previous = urls.get(location);
        if (!previous || product.updatedAt.toISOString() > previous) urls.set(location, product.updatedAt.toISOString());
      }
    }
    const entries = [...urls].map(([location, lastmod]) => `<url><loc>${xml(location)}</loc>${lastmod ? `<lastmod>${xml(lastmod)}</lastmod>` : ''}</url>`);
    res.status(200).type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join('')}</urlset>`);
  } catch (error) { next(error); }
};
app.get('/sitemap.xml', sendSitemap);
app.get('/api/sitemap.xml', sendSitemap);
app.get('/robots.txt', (_req, res) => res.status(200).type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: https://mvbiologicals.com/sitemap.xml\n'));
app.get('/api/products', async (req,res) => { const category = parseCategory(req.query.category); if (req.query.category && !category) return res.status(400).json({ error: 'Invalid category' }); const products = await prisma.product.findMany({ where: { visible: true, ...(category ? { category } : {}) }, include: { images: { orderBy: [{ position: 'asc' }, { id: 'asc' }] }, variants: { orderBy: { id: 'asc' } }, productCategory: true }, orderBy: { createdAt: 'desc' } }); res.json(products.map(productResponse)); });
app.get('/api/products/:id', async (req,res) => { const product=await prisma.product.findFirst({where:{id:Number(req.params.id),visible:true},include:{images:{orderBy:[{position:'asc'},{id:'asc'}]},variants:{orderBy:{id:'asc'}},productCategory:true}});if(!product)return res.status(404).json({error:'Product not found'});res.json(productResponse(product)); });
app.post('/api/enquiries', async (req,res) => { const { name, phone, email, message, productId } = req.body; const category = parseCategory(req.body.category); if (!name || !phone || !message || !category) return res.status(400).json({ error: 'Name, phone, message and a valid section are required' }); const enquiry = await prisma.enquiry.create({ data: { name: String(name).slice(0,160), phone: String(phone).slice(0,40), email: email ? String(email).slice(0,190) : null, message: String(message).slice(0,5000), category, productId: productId ? Number(productId) : null } }); res.status(201).json({ id: enquiry.id, received: true }); });
app.post('/api/admin/login', async (req,res) => { const email = String(req.body.email||'').toLowerCase().trim(); const admin = await prisma.admin.findUnique({ where: { email } }); if (!admin || !(await bcrypt.compare(String(req.body.password||''), admin.passwordHash))) return res.status(401).json({ error: 'Invalid credentials' }); const token = jwt.sign({ id: admin.id }, secret!, { expiresIn: '8h' }); res.cookie('sedyam_admin', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8*60*60*1000, path: '/' }); res.json({ email: admin.email }); });
app.post('/api/admin/logout', (_req,res)=>{res.clearCookie('sedyam_admin',{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'});res.json({ok:true});});
app.get('/api/admin/me', requireAdmin, async (req:AuthedRequest,res) => { const admin=await prisma.admin.findUnique({where:{id:req.adminId},select:{email:true}}); if(!admin)return res.status(401).json({error:'Authentication required'});res.json(admin); });
app.get('/api/admin/dashboard', requireAdmin, async (_req,res) => { const [products,enquiries,newEnquiries,hidden]=await Promise.all([prisma.product.count(),prisma.enquiry.count(),prisma.enquiry.count({where:{status:EnquiryStatus.NEW}}),prisma.product.count({where:{visible:false}})]);res.json({products,enquiries,newEnquiries,hidden}); });
app.get('/api/admin/products',requireAdmin,async(_req,res)=>{const products=await prisma.product.findMany({include:{images:{orderBy:[{position:'asc'},{id:'asc'}]},variants:{orderBy:{id:'asc'}},productCategory:true},orderBy:{updatedAt:'desc'}});res.json(products.map(productResponse));});
app.post('/api/admin/products',requireAdmin,upload.array('images',10),verifyUploadedImages,async(req,res)=>{
  const category=parseCategory(req.body.category),name=String(req.body.name||'').trim(),description=String(req.body.description||''),price=parseMoney(req.body.price),categoryId=req.body.categoryId?Number(req.body.categoryId):null;
  if(categoryId!==null&&(!Number.isInteger(categoryId)||categoryId<1))return res.status(400).json({error:'Invalid category'});
  if(!category||!name||!description||price===undefined)return res.status(400).json({error:'Name, description, valid channel and a non-negative price are required'});
  if(categoryId!==null){const assigned=await prisma.productCategory.findUnique({where:{id:categoryId}});if(!assigned||assigned.channel!==category)return res.status(400).json({error:'Choose a subcategory that belongs to the selected main category'});}
  const files=imageFiles(req.files);try{const created=await prisma.product.create({data:{name:name.slice(0,180),slug:`${slugify(name)}-${Date.now().toString(36)}`,description,division:req.body.division?String(req.body.division).slice(0,180):null,subcategory:req.body.subcategory?String(req.body.subcategory).slice(0,180):null,price,category,categoryId,images:{create:files.map((file,position)=>({path:uploadedPath(file),alt:name.slice(0,240),position}))},variants:{create:parseVariants(req.body.variants)}}});res.status(201).json(await productPayload(created.id));}catch(error){await Promise.all(files.map(file=>fs.promises.unlink(file.path).catch(()=>{})));throw error;}
});
function parseVariants(raw:unknown):{name:string;price:number|null;stock:number;sku:string|null}[]{let input:unknown;try{input=typeof raw==='string'?JSON.parse(raw):raw;}catch{throw new Error('Variants must be valid JSON');}if(input===undefined||input===null||input==='')return [];if(!Array.isArray(input)||input.length>100)throw new Error('Invalid variants list');return input.map((v:any)=>{const name=String(v?.name||'').trim();const price=parseMoney(v?.price);const stock=Number(v?.stock??0);if(!name||name.length>180||price===undefined||!Number.isInteger(stock)||stock<0)throw new Error('Each variant needs a name, valid price and non-negative stock');return{name,price,stock,sku:v?.sku?String(v.sku).slice(0,100):null};});}
app.post('/api/admin/products/import/preview',requireAdmin,workbookUpload.single('workbook'),async(req,res)=>{if(!req.file)return res.status(400).json({error:'Choose a valid .xlsx workbook'});try{const rows=readProductWorkbook(req.file.buffer);const divisions=[...new Set(rows.map(p=>p.division))].map(division=>({division,count:rows.filter(p=>p.division===division).length}));res.json({products:rows.length,divisions});}catch(error){res.status(400).json({error:error instanceof Error?error.message:'Workbook could not be read'});}});
app.post('/api/admin/products/import',requireAdmin,workbookUpload.single('workbook'),async(req,res)=>{if(!req.file)return res.status(400).json({error:'Choose a valid .xlsx workbook'});const fallback=parseCategory(req.body.category);if(!fallback)return res.status(400).json({error:'Choose a valid customer channel'});try{const rows=readProductWorkbook(req.file.buffer);let mapping:Record<string,unknown>={};try{mapping=JSON.parse(String(req.body.divisionMap||'{}'));}catch{}const created=await prisma.$transaction(async(tx)=>{const items=[];for(const [i,p] of rows.entries()){if(await tx.product.findFirst({where:{name:p.name}}))continue;const category=parseCategory(mapping[p.division])||fallback;items.push(await tx.product.create({data:{name:p.name.slice(0,180),slug:`${slugify(p.name)}-${Date.now().toString(36)}-${i}`,category,division:p.division,description:[p.pack&&`Pack size: ${p.pack}`,p.ingredients&&`Technical ingredients: ${p.ingredients}`,p.specification&&`Technical specification: ${p.specification}`,p.benefits&&`Key benefits: ${p.benefits}`,p.dosage&&`Dosage: ${p.dosage}`,p.application&&`Application method: ${p.application}`].filter(Boolean).join('\n\n')}}));}return items;});res.status(201).json({imported:created.length,divisions:new Set(rows.map(x=>x.division)).size,channels:Object.fromEntries(Object.values(Category).map(c=>[c,created.filter(p=>p.category===c).length]))});}catch(error){console.error('Workbook import failed:',error);res.status(400).json({error:error instanceof Error?error.message:'Workbook import failed'});}});
app.put('/api/admin/products/:id',requireAdmin,upload.array('images',10),verifyUploadedImages,async(req,res)=>{
  const id=Number(req.params.id),category=parseCategory(req.body.category),name=String(req.body.name||'').trim(),description=String(req.body.description||''),price=parseMoney(req.body.price),categoryId=req.body.categoryId?Number(req.body.categoryId):null;
  if(categoryId!==null&&(!Number.isInteger(categoryId)||categoryId<1))return res.status(400).json({error:'Invalid category'});
  if(!Number.isInteger(id)||id<1||!category||!name||!description||price===undefined)return res.status(400).json({error:'Name, description, valid channel and a non-negative price are required'});
  if(categoryId!==null){const assigned=await prisma.productCategory.findUnique({where:{id:categoryId}});if(!assigned||assigned.channel!==category)return res.status(400).json({error:'Choose a subcategory that belongs to the selected main category'});}
  const existing=await prisma.product.findUnique({where:{id},include:{images:true}});if(!existing)return res.status(404).json({error:'Product not found'});const files=imageFiles(req.files);const removeIds=(()=>{try{return JSON.parse(String(req.body.removeImageIds||'[]')) as number[]}catch{return []}})();if(!Array.isArray(removeIds)||removeIds.some(x=>!Number.isInteger(x)||x===0||x < -2))return res.status(400).json({error:'Invalid image removal list'});const variants=parseVariants(req.body.variants);
  try{await prisma.$transaction(async tx=>{await tx.product.update({where:{id},data:{name:name.slice(0,180),description,...(removeIds.includes(-1)?{image:null}:{}),...(removeIds.includes(-2)?{image2:null}:{}),...(req.body.division!==undefined?{division:req.body.division?String(req.body.division).slice(0,180):null}:{}),...(req.body.subcategory!==undefined?{subcategory:req.body.subcategory?String(req.body.subcategory).slice(0,180):null}:{}),price,category,categoryId,visible:req.body.visible===undefined?existing.visible:(req.body.visible===true||req.body.visible==='true'),variants:{deleteMany:{},create:variants},images:{create:files.map((file,i)=>({path:uploadedPath(file),alt:name.slice(0,240),position:existing.images.length+i}))}}});const positiveIds=removeIds.filter(imageId=>imageId>0);if(positiveIds.length)await tx.productImage.deleteMany({where:{id:{in:positiveIds},productId:id}});});}catch(error){await Promise.all(files.map(file=>fs.promises.unlink(file.path).catch(()=>{})));throw error;}
  const removed=existing.images.filter(image=>removeIds.includes(image.id));const removedLegacy=[removeIds.includes(-1)?existing.image:null,removeIds.includes(-2)?existing.image2:null].filter((imagePath):imagePath is string=>Boolean(imagePath));await Promise.all([...removed.map(image=>image.path),...removedLegacy].map(imagePath=>imagePath.startsWith('/uploads/')?fs.promises.unlink(uploadedFilePath(imagePath)).catch(()=>{}):Promise.resolve()));res.json(await productPayload(id));
});
app.delete('/api/admin/products/:id/images/:imageId',requireAdmin,async(req,res)=>{const id=Number(req.params.id),imageId=Number(req.params.imageId);if(imageId===-1||imageId===-2){const product=await prisma.product.findUnique({where:{id},select:{image:true,image2:true}});const imagePath=imageId===-1?product?.image:product?.image2;if(!imagePath)return res.status(404).json({error:'Image not found'});await prisma.product.update({where:{id},data:imageId===-1?{image:null}:{image2:null}});if(imagePath.startsWith('/uploads/'))await fs.promises.unlink(uploadedFilePath(imagePath)).catch(()=>{});return res.json({deleted:true});}const image=await prisma.productImage.findFirst({where:{id:imageId,productId:id}});if(!image)return res.status(404).json({error:'Image not found'});await prisma.productImage.delete({where:{id:imageId}});if(image.path.startsWith('/uploads/'))await fs.promises.unlink(uploadedFilePath(image.path)).catch(()=>{});res.json({deleted:true});});
app.patch('/api/admin/products/:id',requireAdmin,async(req,res)=>{const id=Number(req.params.id);const data:any={};if(typeof req.body.visible==='boolean')data.visible=req.body.visible;if(req.body.category!==undefined){const category=parseCategory(req.body.category);if(!category)return res.status(400).json({error:'Invalid category'});data.category=category;}if(req.body.division!==undefined)data.division=String(req.body.division).slice(0,180);if(!Object.keys(data).length)return res.status(400).json({error:'No valid changes provided'});res.json(await prisma.product.update({where:{id},data}));});
app.delete('/api/admin/products/:id',requireAdmin,async(req,res)=>{const id=Number(req.params.id);const p=await prisma.product.findUnique({where:{id},include:{images:true}});if(!p)return res.status(404).json({error:'Product not found'});await prisma.product.delete({where:{id}});const paths=[p.image,p.image2,...p.images.map(image=>image.path)].filter((value):value is string=>Boolean(value)&&value!.startsWith('/uploads/'));await Promise.all([...new Set(paths)].map(value=>fs.promises.unlink(uploadedFilePath(value)).catch(()=>{})));res.json({deleted:true});});
app.get('/api/admin/enquiries',requireAdmin,async(_req,res)=>res.json(await prisma.enquiry.findMany({include:{product:{select:{name:true}}},orderBy:{createdAt:'desc'}})));
app.patch('/api/admin/enquiries/:id',requireAdmin,async(req,res)=>{const status=String(req.body.status) as EnquiryStatus;if(!Object.values(EnquiryStatus).includes(status))return res.status(400).json({error:'Invalid status'});res.json(await prisma.enquiry.update({where:{id:Number(req.params.id)},data:{status}}));});
app.delete('/api/admin/enquiries/:id',requireAdmin,async(req,res)=>{const id=Number(req.params.id);if(!Number.isInteger(id)||id<1)return res.status(400).json({error:'Invalid enquiry id'});const enquiry=await prisma.enquiry.findUnique({where:{id},select:{id:true}});if(!enquiry)return res.status(404).json({error:'Enquiry not found'});await prisma.enquiry.delete({where:{id}});res.json({deleted:true});});
// Serve React frontend in production
const frontendDist = path.resolve(process.cwd(), 'dist');
app.use(express.static(frontendDist));
app.use((req, res, next) => {
  if (
    req.method !== 'GET' ||
    req.path === '/api' ||
    req.path.startsWith('/api/') ||
    req.path === '/uploads' ||
    req.path.startsWith('/uploads/')
  ) {
    return next();
  }

  res.sendFile(path.join(frontendDist, 'index.html'), (err) => {
    if (err) next(err);
  });
});
app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{const code=(err as {code?:string})?.code;console.error('Request failed:',code|| (err instanceof Error?err.name:'UnknownError'));if(err instanceof multer.MulterError)return res.status(400).json({error:err.code==='LIMIT_FILE_SIZE'?'Each image must be 5 MB or smaller':'Image upload limit exceeded'});if(code==='P2002')return res.status(409).json({error:'A product or variant with these details already exists'});if(code==='P2003')return res.status(400).json({error:'Choose a valid category'});if(err instanceof Error&&/image|variant/i.test(err.message))return res.status(400).json({error:err.message});res.status(500).json({error:'Something went wrong'});});
app.listen(port,()=>console.log(`SEDYAM API listening on http://localhost:${port}`));
