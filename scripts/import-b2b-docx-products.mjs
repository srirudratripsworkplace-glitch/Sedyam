import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const sharedImage='/uploads/catalogue/b2b/bulk-cultures/b2b-bulk-cultures.jpg';
const bacteria=['Azotobacter chroococcum','Azospirillum brasilense','Rhizobium japonicum','Bacillus megaterium','Bacillus mucilaginosus','Pseudomonas chlororaphis','Pseudomonas fluorescens','Bacillus subtilis','Bacillus clausii','Bacillus coagulans','Lactobacillus sporogenes','Lactobacillus plantarum','Methylobacterium (PPFM)'];
const fungi=['Mycorrhizal Biofertilizers (VAM)','Aspergillus awamori','Trichoderma viride','Trichoderma harzianum','Paecilomyces lilacinus','Metarhizium anisopliae','Verticillium lecanii'];
try {
 const categoryMap=new Map();
 for (const [name,channel] of [['Bacterial Biofertilizers & Microbial Cultures','B2B'],['Fungal Biofertilizers & Biological Cultures','B2B']]) {
   let row=await prisma.productCategory.findFirst({where:{name,channel}});
   if(!row) row=await prisma.productCategory.create({data:{name,channel}});
   categoryMap.set(name,row.id);
 }
 const current=await prisma.product.findMany({where:{category:'B2B'},select:{id:true,name:true}});
 for(const p of current) await prisma.product.update({where:{id:p.id},data:{image:sharedImage,image2:null,categoryId:categoryMap.get(/VAM|Mycorrhiza/i.test(p.name)?'Fungal Biofertilizers & Biological Cultures':'Bacterial Biofertilizers & Microbial Cultures'),images:{deleteMany:{},create:{path:sharedImage,alt:'MV Biologicals bulk microbial cultures',position:0}}}});
 let added=0;
 for(const [name,subcategory] of [...bacteria.map(name=>[name,'Bacterial Biofertilizers & Microbial Cultures']),...fungi.map(name=>[name,'Fungal Biofertilizers & Biological Cultures'])]) {
   if(await prisma.product.findFirst({where:{name,category:'B2B'}})) continue;
   const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
   await prisma.product.create({data:{name,slug:`bulk-${slug}`,category:'B2B',categoryId:categoryMap.get(subcategory),division:'Bulk microbial cultures & biological formulations',subcategory,description:`Bulk microbial culture supplied for biofertilizer manufacturers, agricultural input companies, formulators, distributors and institutional buyers.\n\nSupply format: Bulk liquid microbial cultures and selected fungal formulations.\n\nMinimum order quantity: 200 L\n\nPacking size: 20 L (minimum 10 cans)\n\nCFU concentration: Customized as mutually agreed, subject to technical feasibility and product specifications.`,image:sharedImage,images:{create:{path:sharedImage,alt:`MV Biologicals bulk culture: ${name}`,position:0}}}});
   added++;
 }
 console.log(JSON.stringify({added,existingB2bUpdated:current.length,sharedImage}));
} finally {await prisma.$disconnect();}
