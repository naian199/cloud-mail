<template>
  <aside class="workspace-list" :aria-label="t('mailChatTitle')">
    <header class="workspace-list-header">
      <span class="workspace-kicker">Cloud Mail</span>
      <div class="workspace-list-title">
        <h1>{{ t('mailChatTitle') }}</h1>
        <RouterLink class="workspace-new" :to="{path:'/mail-chat',query:{compose:'1'}}" :title="t('mailChatNew')" :aria-label="t('mailChatNew')">+</RouterLink>
      </div>
      <UniversalSearch ref="search" workspace :account-id="accountId" :accounts="accounts" @account="switchWorkspaceAccount" />
    </header>
    <nav class="conversation-categories workspace-filters" :aria-label="t('navigationMenu')">
      <button v-for="tab in tabs" :key="tab.id" type="button" :data-workspace-filter="tab.id"
        :class="{'category-active':filter===tab.id}" :aria-pressed="filter===tab.id" @click="setFilter(tab.id)">
        {{ t(tab.label) }}
      </button>
    </nav>
    <div class="workspace-caption">
      <span :title="mailbox" translate="no">{{ mailbox }}</span>
      <button type="button" data-workspace-unread :aria-pressed="onlyUnread" @click="onlyUnread=!onlyUnread">
        {{ t('mailChatUnread') }}
      </button>
    </div>
    <div ref="scroll" class="all-entries workspace-entries" v-loading="loading&&!loaded">
      <ListState :state="error" :retrying="loading" @retry="load(true)" />
      <button v-for="item in visible" :key="item.type+':'+item.id" class="all-entry workspace-row" type="button"
        :data-all="item.id" :data-type="item.type" :aria-current="selected(item)?'true':undefined" @click="openItem(item)">
        <UserAvatar v-if="isMail(item)" :profile="item.source.profile" :email="item.source.peers?.[0]" :size="42" />
        <span v-else class="workspace-room-avatar"><Icon :icon="item.type==='channel'?'cloud-mail:channel':'cloud-mail:group'" width="20" /></span>
        <span class="workspace-row-copy">
          <strong dir="auto">{{ title(item) }}<OfficialBadge v-if="isMail(item)" :profile="item.source.profile" /></strong>
          <small dir="auto"><span class="workspace-row-type">{{ kindLabel(item) }}</span> · {{ preview(item) }}</small>
        </span>
        <span class="workspace-meta"><time>{{ shortTime(item.time) }}</time>
          <span v-if="item.source.unread" class="workspace-badge" :aria-label="n(item.source.unread)+' '+t('chatUnread')">{{ item.source.unread>99?n(99)+'+':n(item.source.unread) }}</span>
        </span>
      </button>
      <el-empty v-if="loaded&&!error&&!visible.length" :description="t('chatAllEmpty')" :image-size="70" />
      <el-button v-if="hasNext" class="workspace-more" text :loading="paging" @click="more">{{ t('mailChatMoreConversations') }}</el-button>
    </div>
    <footer class="workspace-shortcuts">
      <RouterLink to="/mail-chat?contacts=1">{{ t('mailChatContacts') }}</RouterLink>
      <RouterLink to="/rooms?kind=group&create=1">{{ t('roomCreate') }}</RouterLink>
      <RouterLink to="/inbox">{{ t('inbox') }}</RouterLink>
    </footer>
  </aside>
</template>
<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import UserAvatar from '@/components/user-avatar.vue';
import UniversalSearch from '@/components/universal-search.vue';
import ListState from '@/components/list-state.vue';
import { mailConversations } from '@/request/mail-chat';
import { listRooms } from '@/request/rooms';
import { accountList } from '@/request/account';
import { hasPerm } from '@/perm/perm';
import { useAccountStore } from '@/store/account';
import { useUserStore } from '@/store/user';
import { categoryUnread } from '@/composables/use-category-unread';
import { mergeChats } from '../../../shared/chat-all.mjs';

const { t,n,locale }=useI18n(), route=useRoute(), router=useRouter();
const store=useAccountStore(), user=useUserStore();
const accounts=ref([user.user.account].filter(Boolean));
const accountId=computed(()=>Number(store.currentAccountId||user.user.account?.accountId)||undefined);
const mailbox=computed(()=>store.currentAccount?.email||user.user.account?.email||'');
const tabs=[{id:'all',label:'appAll'},{id:'direct',label:'navDirect'},{id:'room',label:'roomTitle'},{id:'external',label:'navMail'}];
const filter=ref('all'), onlyUnread=ref(false), scroll=ref(null), search=ref(null);
const internal=ref([]), external=ref([]), rooms=ref([]), cursors=ref({});
const loading=ref(false), paging=ref(false), loaded=ref(false), error=ref('');
let sequence=0, timer, unmounted=false, rememberedScroll=0;
function switchWorkspaceAccount(){if(route.name!=='chat-all')router.replace({path:'/chat'});}
function setFilter(value){filter.value=value;if(scroll.value)scroll.value.scrollTop=0;}
const isMail=item=>item.type==='direct'||item.type==='external';
const title=item=>isMail(item)?(item.source.profile?.remark||item.source.profile?.displayName||(item.source.peers||[]).join(', ')):item.source.name;
const kindLabel=item=>t(({direct:'navDirect',external:'navMail',channel:'roomChannel',group:'roomGroup'})[item.type]);
const preview=item=>item.source.status==='invited'?t('roomInvited'):item.source.preview||item.source.subject||kindLabel(item);
const stamp=value=>String(value||'').replace('T',' ').slice(0,19);
const visible=computed(()=>{
  const {items,invites}=mergeChats({direct:internal.value,rooms:rooms.value});
  const all=[...items,...external.value.map(c=>({type:'external',id:c.key,time:stamp(c.createTime),source:c}))].sort((a,b)=>b.time.localeCompare(a.time));
  return [...invites,...all].filter(i=>(
    filter.value==='all'||i.type===filter.value||filter.value==='room'&&!isMail(i)
  )&&(!onlyUnread.value||i.source.status==='invited'||Number(i.source.unread)>0));
});
function shortTime(value){
  if(!value)return '';
  const date=new Date(value.replace(' ','T')+'Z');
  if(Number.isNaN(date.getTime()))return '';
  return date.toDateString()===new Date().toDateString()
    ?date.toLocaleTimeString(locale.value,{hour:'2-digit',minute:'2-digit'}):date.toLocaleDateString(locale.value);
}
function selected(item) {
  return isMail(item) ? route.query.conversation===item.id&&Number(route.query.accountId)===accountId.value
    :route.query.room===item.id;
}
function openItem(item){
  if(selected(item))return;
  if(isMail(item)) {
    if(!accountId.value)return;
    router.push({path:item.type==='external'?'/external-mail':'/mail-chat',query:{accountId:String(accountId.value),conversation:item.id,workspace:'1'}});
  }else router.push({path:'/rooms',query:{kind:item.type,room:item.id,workspace:'1'}});
}
function cursor(page){
  if(!page.hasMore)return null;
  const last=[...(page.conversations||[])].reverse().find(r=>Number(r.latestId)>0);
  return last?.latestId||null;
}
const groups=computed(()=>filter.value==='external'?['external']:filter.value==='direct'?['internal']:filter.value==='room'?[]:['internal','external']);
const hasNext=computed(()=>groups.value.some(k=>cursors.value[k]));
const listFor=k=>k==='external'?external:internal;
function mergePage(k, page, replace){
  const list=listFor(k);
  const map=new Map((replace?[]:list.value).map(c=>[c.key,c]));
  (page.conversations||[]).filter(c=>k==='external'?c.category==='external':c.category!=='external').forEach(c=>map.set(c.key,c));
  (page.removedKeys||[]).forEach(key=>map.delete(key));
  list.value=[...map.values()];
}
async function load(reset=false){
  if(!accountId.value||unmounted)return;
  const mine=++sequence, account=accountId.value;
  loading.value=true; paging.value=false;
  try {
    const [i,e,r]=await Promise.all([mailConversations({accountId:account,category:'internal'}),mailConversations({accountId:account,category:'external'}),listRooms()]);
    if(mine!==sequence||unmounted)return;
    mergePage('internal',i,reset);mergePage('external',e,reset);
    if(reset||!loaded.value)cursors.value={internal:cursor(i),external:cursor(e)};
    rooms.value=Array.isArray(r)?r:[];loaded.value=true;error.value='';
  }catch{if(mine===sequence&&!unmounted)error.value=loaded.value?'stale':'failed';}
  finally{if(mine===sequence)loading.value=false;}
}
async function more(){
  if(paging.value||loading.value)return;
  const mine=sequence, account=accountId.value, kinds=groups.value.filter(k=>cursors.value[k]);
  paging.value=true;
  try{
    const pages=await Promise.all(kinds.map(k=>mailConversations({accountId:account,category:k,before:cursors.value[k]})));
    if(mine!==sequence||unmounted)return;
    pages.forEach((p,i)=>{const k=kinds[i];mergePage(k,p,false);cursors.value[k]=cursor(p);});
    error.value='';
  }catch{if(mine===sequence&&!unmounted)error.value='stale';}
  finally{if(mine===sequence)paging.value=false;}
}
watch(accountId,()=>{
  internal.value=[];external.value=[];rooms.value=[];cursors.value={};loaded.value=false;error.value='';
  load(true);
},{immediate:true});
const unreadRevision=computed(()=>{
  const a=categoryUnread.value.accounts[accountId.value]||{}, g=categoryUnread.value.categories||{};
  return [a.chat,a.external,g.group,g.channel].join('|');
});
function refreshSoon(){clearTimeout(timer);timer=setTimeout(()=>{if(!paging.value)load()},400)}
watch(unreadRevision,refreshSoon);
watch(()=>route.name,async(name,old)=>{
  if(old==='chat-all')rememberedScroll=scroll.value?.scrollTop||0;
  if(name==='chat-all'){await nextTick();if(scroll.value)scroll.value.scrollTop=rememberedScroll;refreshSoon();}
});
function keydown(e){
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&scroll.value?.getClientRects().length){e.preventDefault();search.value?.focus();}
}
onMounted(async()=>{
  document.addEventListener('keydown',keydown);
  if(!hasPerm('account:query'))return;
  let cursor=0,sort,all=[];
  try{
    for(let i=0;i<20;i++){
      const page=await accountList(cursor,50,sort);if(unmounted)return;
      all.push(...page);
      if(page.length<50)break;
      cursor=page.at(-1).accountId;sort=page.at(-1).sort;
    }
    const active=all.filter(a=>a.status===0);if(active.length)accounts.value=active;
  }catch{/* Current mailbox is still usable. */}
});
onBeforeUnmount(()=>{unmounted=true;++sequence;clearTimeout(timer);document.removeEventListener('keydown',keydown)});
</script>
<style scoped>
.workspace-list{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--el-bg-color);border:1px solid var(--el-border-color);border-radius:20px;}
.workspace-list-header{position:relative;padding:20px 15px 10px;}
.workspace-kicker{font-size:12px;letter-spacing:.09em;font-weight:800;text-transform:uppercase;color:var(--el-color-primary);}
.workspace-list-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:4px 0 13px;}
.workspace-list-title h1{font-size:23px;letter-spacing:-.03em;line-height:1.25;overflow-wrap:anywhere;}
.workspace-new{width:36px;height:36px;display:grid;place-items:center;flex:none;text-decoration:none;border-radius:10px;background:var(--el-color-primary-light-9);color:var(--el-text-color-primary);font-size:23px;}
.workspace-list-header :deep(.universal-search>.search){margin:0;width:100%;}
.workspace-list-header :deep(.el-input__wrapper){min-height:39px;border-radius:11px;background:var(--el-fill-color-extra-light);}
.workspace-list-header:has(:deep(.omni-results)){position:static;}
.workspace-list-header :deep(.omni-results){inset:132px 0 0;border-top:1px solid var(--el-border-color);padding:8px;}
.workspace-filters{display:flex;flex-wrap:wrap;gap:3px;margin:0 11px 8px;padding:3px;border-radius:10px;background:var(--el-fill-color-light);}
.workspace-filters button{flex:1;min-height:34px;cursor:pointer;border-radius:7px;padding:4px;font-size:13px;white-space:normal;}
.workspace-filters button.category-active{background:var(--el-bg-color);box-shadow:0 1px 5px #20193628;font-weight:750;}
.workspace-caption{padding:2px 15px 8px;display:flex;align-items:center;justify-content:space-between;gap:6px;color:var(--el-text-color-secondary);font-size:12px;}
.workspace-caption span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.workspace-caption button{white-space:nowrap;padding:4px 6px;border-radius:5px;cursor:pointer;}
.workspace-caption button[aria-pressed=true]{background:var(--el-color-primary-light-9);color:var(--el-text-color-primary);font-weight:700;}
.workspace-entries{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;padding:0 7px 7px;}
.workspace-row{display:flex;align-items:center;gap:9px;width:100%;padding:10px 8px;min-height:66px;border-radius:11px;text-align:start;cursor:pointer;}
.workspace-row:hover{background:var(--el-fill-color-light);}
.workspace-row[aria-current=true]{background:var(--el-color-primary-light-9);border-inline-start:3px solid var(--el-color-primary);padding-inline-start:5px;}
.workspace-row :deep(.user-avatar),.workspace-room-avatar{flex:none;}
.workspace-room-avatar{display:grid;place-items:center;border-radius:12px;width:42px;height:42px;background:var(--el-color-primary-light-9);color:var(--el-color-primary);}
.workspace-row-copy{min-width:0;flex:1;display:grid;gap:4px;}
.workspace-row-copy strong,.workspace-row-copy small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.workspace-row-copy small,.workspace-meta{font-size:12px;color:var(--el-text-color-secondary);}
.workspace-row-type{font-weight:650;}
.workspace-meta{display:grid;justify-items:end;gap:5px;max-width:31%;flex:none;}
.workspace-badge{background:#5941c0;color:#fff;padding:1px 6px;border-radius:10px;font-size:11px;}
.workspace-more{display:block;margin:8px auto;}
.workspace-shortcuts{display:flex;flex-wrap:wrap;gap:8px 12px;padding:10px 14px;border-top:1px solid var(--el-border-color);font-size:12px;}
.workspace-shortcuts a{color:var(--el-text-color-primary);text-decoration:none;}
.workspace-shortcuts a:hover{text-decoration:underline;}
.workspace-list :is(button,a):focus-visible{outline:2px solid var(--el-color-primary);outline-offset:-2px;}
@media(max-width:767px),(max-width:1024px) and (max-height:500px) and (pointer:coarse){
 .workspace-list{border:0;border-radius:0;}
 .workspace-list-header{padding-top:11px;}
 .workspace-list-header :deep(.omni-results){top:122px;}
}
</style>
