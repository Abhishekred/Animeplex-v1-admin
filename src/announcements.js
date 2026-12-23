import { escapeHtml as esc } from './utils.js';

const fields = ['title','body','type','action_url','action_label','image_url','min_version','max_version'];
const initial = () => ({title:'',body:'',type:'info',action_url:'',action_label:'',image_url:'',min_version:'',max_version:''});

export async function loadAnnouncements(supabase,state) {
  const {data,error} = await supabase.rpc('animeplex_admin_list_announcements');
  if(error) throw error;
  state.announcements = Array.isArray(data) ? data : [];
}

export function announcementPayload(form,id=null) {
  const value = name => String(form.get(name)||'').trim();
  const payload = {p_id:id};
  for(const name of fields) payload['p_'+name] = value(name) || null;
  return payload;
}

export async function saveAnnouncement(supabase,state,form) {
  const payload=announcementPayload(form,state.announcementEditId || null);
  const {data,error}=await supabase.rpc('animeplex_admin_save_announcement',payload);
  if(error)throw error;
  state.announcementEditId=null;
  await loadAnnouncements(supabase,state);
  return data;
}

export async function setAnnouncementActive(supabase,state,id,active) {
  const {data,error}=await supabase.rpc('animeplex_admin_set_announcement_active',{p_id:id,p_active:active});
  if(error)throw error;
  if(state.announcementEditId===id)state.announcementEditId=null;
  await loadAnnouncements(supabase,state);
  return data;
}

export function announcementsPage(state) {
  const rows=state.announcements||[];
  const selected=rows.find(row=>row.id===state.announcementEditId&&!row.is_active);
  const d=selected||initial();
  const disabled=state.busy?' disabled':'';
  const input=(label,name,type='text',limit=1800,placeholder='')=>`<label class="field-label">${esc(label)}<input class="field" type="${type}" name="${name}" maxlength="${limit}" value="${esc(d[name]||'')}" placeholder="${esc(placeholder)}"></label>`;
  const choices=['info','warning','update'].map(t=>`<option value="${t}" ${d.type===t?'selected':''}>${t}</option>`).join('');
  const list=rows.map(row=>`<div class="card" style="margin-bottom:12px"><div class="card-body"><h3>${esc(row.title)}</h3><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(row.body)}</p><p>${row.is_active?'Published':'Draft / paused'} · ${esc(row.type)}</p><div style="display:flex;flex-wrap:wrap;gap:8px">${row.is_active?`<button type="button" class="btn" data-action="announcement-pause" data-id="${esc(row.id)}"${disabled}>Pause</button>`:`<button type="button" class="btn" data-action="announcement-edit" data-id="${esc(row.id)}"${disabled}>Edit</button><button type="button" class="btn btn-primary" data-action="announcement-publish" data-id="${esc(row.id)}"${disabled}>Publish</button>`}</div></div></div>`).join('');
  return `<div class="page-head"><div><div class="eyebrow">Management</div><h1 class="heading">Announcements</h1><p class="subtitle">Publish in-app notices to AnimePlex. Firebase push notifications are separate.</p></div><button type="button" class="btn" data-action="announcement-refresh"${disabled}>Refresh</button></div>
  <section class="card"><div class="card-body"><h2>${selected?'Edit draft':'New announcement'}</h2><p>Save a draft, then publish it when ready. Pausing prevents new devices from receiving it; already received history stays on the device.</p>
  <form id="announcement-draft"><label class="field-label">Title<input class="field" name="title" required maxlength="120" value="${esc(d.title)}"></label>
  <label class="field-label">Message<textarea class="field" name="body" rows="5" required maxlength="4000">${esc(d.body)}</textarea></label>
  <label class="field-label">Type<select class="field" name="type">${choices}</select></label>
  ${input('Action link (optional)','action_url','url',1800,'https://…')}${input('Button label (optional)','action_label','text',80,'Open')}${input('Image URL (optional)','image_url','url',1800,'https://…')}
  ${input('Minimum app version (optional)','min_version','text',30,'1.0.0')}${input('Maximum app version (optional)','max_version','text',30,'2.0.0')}
  <button type="submit" class="btn btn-primary"${disabled}>Save draft</button> ${selected?`<button type="button" class="btn" data-action="announcement-new"${disabled}>Cancel edit</button>`:''}</form></div></section>
  <h2 style="margin-top:24px">Saved announcements</h2>${list||'<p>No announcements yet.</p>'}`;
}
