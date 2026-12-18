const API=`${window.CC_API_BASE || ''}/api`; 
const fields={
 careers:[['title','Title','text',true],['slug','URL slug','text',false],['location','Location','text'],['employmentType','Employment type','text'],['summary','Short summary','textarea'],['description','Description','textarea'],['requirements','Requirements','textarea'],['deadline','Application deadline','date'],['status','Status','select',['draft','open','closed']]],
 blogs:[['title','Title','text',true],['slug','URL slug','text'],['excerpt','Excerpt','textarea'],['body','Article body','textarea'],['author','Author','text'],['status','Status','select',['draft','published']]],
 projects:[['title','Title','text',true],['slug','URL slug','text'],['summary','Short summary','textarea'],['body','Project details','textarea'],['category','Category','text'],['technologies','Technologies (comma separated)','text'],['displayOrder','Display order','number'],['status','Status','select',['draft','published']]],
};
const labels={careers:'Careers',blogs:'Blog posts',projects:'Projects'};
const $=(selector)=>document.querySelector(selector);
const state={type:'careers',items:[],editing:null,careerMode:'roles',appFilter:'all',applications:[]};
async function api(url,options={}){const response=await fetch(API+url,{credentials:'include',...options});const data=response.status===204?null:await response.json().catch(()=>({}));if(!response.ok)throw new Error(data?.error||'Request failed.');return data;}
function escapeHtml(value=''){return String(value).replace(/[&<>"']/g,(char)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function showLoggedIn(){ $('#login-view').hidden=true;$('#dashboard').hidden=false;$('#logout-button').hidden=false;loadTab(); }
function renderFields(item={}){
 const form=$('#content-form');form.innerHTML='';
 for(const [key,label,type,requiredOrOptions] of fields[state.type]){
  const wrapper=document.createElement('label');wrapper.textContent=label;
  let control;
  if(type==='textarea'){control=document.createElement('textarea');control.rows=key==='body'||key==='description'||key==='requirements'?8:3;control.value=item[key]||'';}
  else if(type==='select'){control=document.createElement('select');for(const option of requiredOrOptions){const el=document.createElement('option');el.value=option;el.textContent=option[0].toUpperCase()+option.slice(1);control.append(el);}control.value=item[key]||requiredOrOptions[0];}
  else {control=document.createElement('input');control.type=type;control.value=item[key]??'';if(type==='date'&&control.value)control.value=String(control.value).slice(0,10);}
  control.name=key;if(requiredOrOptions===true)control.required=true;wrapper.append(control);form.append(wrapper);
 }
 {
  const image=document.createElement('label');image.textContent='Upload cover image (JPEG, PNG, WebP or GIF; max 5 MB)';const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp,image/gif';input.name='imageFile';image.append(input);if(item.coverImage){const preview=document.createElement('img');preview.src=item.coverImage;preview.alt='Current cover image';preview.className='admin-image-preview';image.append(preview);}form.append(image);
 }
 const actions=document.createElement('div');actions.className='admin-form-actions';actions.innerHTML='<button class="btn btn-primary" type="submit">Save</button><button class="btn btn-light" type="button" id="cancel-edit">Cancel</button>';
 if(state.editing){const del=document.createElement('button');del.className='btn btn-danger';del.type='button';del.textContent='Delete';del.id='delete-item';actions.append(del);}
 form.append(actions);$('#editor-title').textContent=`${state.editing?'Edit':'Create'} ${state.type==='blogs'?'blog post':state.type.slice(0,-1)}`;$('#editor-message').textContent='';
 $('#cancel-edit').addEventListener('click',()=>resetEditor());$('#delete-item')?.addEventListener('click',deleteItem);
}
function resetEditor(){state.editing=null;renderFields();}
async function loadTab(){
 $('#editor-message').textContent='';
 document.querySelectorAll('[data-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===state.type)));
 const title=state.type==='blogs'?'Blog posts':state.type==='projects'?'Projects':'Careers';
 $('#workspace-title').textContent=title;
 $('#workspace-description').textContent=state.type==='careers'?'Manage open roles and review candidate applications.':state.type==='blogs'?'Write, edit and publish articles.':'Showcase your selected work.';
 $('#career-subtabs').hidden=state.type!=='careers';
 const isCareerApps=state.type==='careers'&&state.careerMode==='applications';
 const showApplications=state.type==='applications'||isCareerApps;
 $('.admin-columns').hidden=showApplications;
 $('#applications-list').hidden=!showApplications;
 $('#application-filters').hidden=!showApplications;
 $('#new-item').hidden=showApplications;
 $('#new-item').textContent=state.type==='blogs'?'+ New post':state.type==='projects'?'+ Add project':'+ Add role';
 if(showApplications){await loadApplications();return;}
 try{state.items=await api(`/admin/${state.type}`);renderList();resetEditor();}catch(error){$('#items-list').textContent=error.message;}
}

function renderList(){const container=$('#items-list');container.innerHTML='';if(!state.items.length){container.textContent='No entries yet.';return;}
 for(const item of state.items){const row=document.createElement('div');row.className='admin-item';const info=document.createElement('div');info.innerHTML=`<span class="admin-item-title">${escapeHtml(item.title)}</span><span class="admin-item-meta">${escapeHtml(item.status)} · /${escapeHtml(item.slug)}</span>`;const actions=document.createElement('div');actions.className='admin-item-actions';const edit=document.createElement('button');edit.type='button';edit.textContent='Edit';edit.addEventListener('click',()=>{state.editing=item.id;renderFields(item);});actions.append(edit);row.append(info,actions);container.append(row);}
}
$('#content-form').addEventListener('submit',async(event)=>{
 event.preventDefault();const form=event.currentTarget;const data=Object.fromEntries(new FormData(form).entries());const image=form.elements.imageFile?.files?.[0];delete data.imageFile;
 for(const key of ['deadline'])if(data[key]==='')data[key]=null;
 if(state.type==='projects')data.displayOrder=Number(data.displayOrder||0);
 const message=$('#editor-message');message.textContent='Saving…';
 try{
  if(image){const upload=new FormData();upload.append('image',image);const result=await api('/admin/uploads',{method:'POST',body:upload});data.coverImage=result.url;}
  const editing=state.editing;await api(`/admin/${state.type}${editing?`/${editing}`:''}`,{method:editing?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  message.textContent='Saved.';state.editing=null;state.items=await api(`/admin/${state.type}`);renderList();renderFields();
 }catch(error){message.textContent=error.message;}
});
async function deleteItem(){if(!state.editing)return;const item=state.items.find(x=>String(x.id)===String(state.editing));if(!window.confirm(`Delete “${item?.title||'this item'}”?`))return;try{await api(`/admin/${state.type}/${state.editing}`,{method:'DELETE'});state.items=await api(`/admin/${state.type}`);renderList();resetEditor();}catch(error){$('#editor-message').textContent=error.message;}}
$('#new-item').addEventListener('click',resetEditor);
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{state.type=button.dataset.tab;loadTab();}));
async function loadApplications(){
 const target=$('#applications-list');target.innerHTML='<p class="admin-loading">Loading applications…</p>';
 try{
  state.applications=await api('/admin/applications');
  $('#application-count').textContent=state.applications.length?String(state.applications.length):'';
  const items=state.applications.filter(item=>state.appFilter==='all'||item.status===state.appFilter);
  target.innerHTML='';
  if(!items.length){target.innerHTML='<div class="admin-empty"><span>✉</span><h2>No applications here yet</h2><p>Applications matching this view will appear here.</p></div>';return;}
  for(const item of items){
   const card=document.createElement('article');card.className='application-row';
   card.innerHTML=`<div class="application-avatar" aria-hidden="true">${escapeHtml(item.fullName.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase())}</div><div class="application-person"><h2>${escapeHtml(item.fullName)}</h2><p>${escapeHtml(item.careerTitle)} · ${new Date(item.createdAt).toLocaleDateString()}</p><a href="mailto:${encodeURIComponent(item.email)}">${escapeHtml(item.email)}</a>${item.phone?`<span>${escapeHtml(item.phone)}</span>`:''}${item.coverLetter?`<p class="application-answer"><strong>Why this role</strong><br>${escapeHtml(item.coverLetter)}</p>`:''}${item.portfolioUrl?`<a href="${escapeHtml(item.portfolioUrl)}" target="_blank" rel="noopener noreferrer">View portfolio ↗</a>`:''}</div><div class="application-tools"><label class="status-select-label">Status<select class="application-status" aria-label="Application status">${['new','reviewing','shortlisted','rejected','hired'].map(status=>`<option value="${status}" ${item.status===status?'selected':''}>${status[0].toUpperCase()+status.slice(1)}</option>`).join('')}</select></label><div class="application-actions"></div></div>`;
   const select=card.querySelector('.application-status');select.addEventListener('change',async()=>{select.disabled=true;try{await api(`/admin/applications/${item.id}/status`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:select.value})});item.status=select.value;await loadApplications();}catch(error){alert(error.message);select.value=item.status;}finally{select.disabled=false;}});
   const actions=card.querySelector('.application-actions');
   if(item.hasResume){const resume=document.createElement('button');resume.type='button';resume.textContent='Download resume';resume.addEventListener('click',async()=>{try{const response=await fetch(`${API}/admin/applications/${item.id}/resume`,{credentials:'include'});if(!response.ok)throw new Error('Could not download resume.');const url=URL.createObjectURL(await response.blob());const link=document.createElement('a');link.href=url;link.download='candidate-resume.pdf';link.click();URL.revokeObjectURL(url);}catch(error){alert(error.message);}});actions.append(resume);}
   const del=document.createElement('button');del.type='button';del.className='danger-link';del.textContent='Delete';del.addEventListener('click',async()=>{if(confirm('Delete this application?')){await api(`/admin/applications/${item.id}`,{method:'DELETE'});loadApplications();}});actions.append(del);target.append(card);
  }
 }catch(error){target.textContent=error.message;}
}
document.querySelectorAll('[data-career-mode]').forEach(button=>button.addEventListener('click',()=>{state.careerMode=button.dataset.careerMode;document.querySelectorAll('[data-career-mode]').forEach(tab=>tab.setAttribute('aria-pressed',String(tab===button)));loadTab();}));
document.querySelectorAll('[data-app-filter]').forEach(button=>button.addEventListener('click',()=>{state.appFilter=button.dataset.appFilter;document.querySelectorAll('[data-app-filter]').forEach(tab=>tab.setAttribute('aria-pressed',String(tab===button)));loadApplications();}));
$('#login-form').addEventListener('submit',async(event)=>{event.preventDefault();const form=event.currentTarget;$('#login-message').textContent='Signing in…';try{await api('/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});form.reset();showLoggedIn();}catch(error){$('#login-message').textContent=error.message;}});
$('#logout-button').addEventListener('click',async()=>{try{await api('/admin/logout',{method:'POST'});}finally{location.reload();}});
api('/admin/me').then(showLoggedIn).catch(()=>{});
