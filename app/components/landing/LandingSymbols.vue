<template>
  <svg xmlns="http://www.w3.org/2000/svg" class="symbols" aria-hidden="true">
    <symbol id="draft-icon" viewBox="0 0 24 24">
      <path d="M12 20h9M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5M4 15l5 5" />
    </symbol>
    <symbol id="research-icon" viewBox="0 0 24 24">
      <path d="M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15" />
    </symbol>
    <symbol id="diary-icon" viewBox="0 0 24 24">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5" />
    </symbol>
    <symbol id="down" viewBox="0 0 24 24"><path d="m5 9 7 7 7-7" /></symbol>
    <symbol id="arrow" viewBox="0 0 24 24"><path d="M3 12h17m-7-7 7 7-7 7" /></symbol>
    <symbol id="plus" viewBox="0 0 24 24"><path d="M4 12h16M12 4v16" /></symbol>
    <symbol id="download" viewBox="0 0 24 24">
      <path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </symbol>
    <symbol id="file" viewBox="0 0 24 24">
      <path
        d="M13.5 2.5h-8a1 1 0 0 0-1 1v17a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V8.4zM13.5 2.5v6h6M8 13h8m-8 4h5"
      />
    </symbol>
    <symbol id="edit" viewBox="0 0 32 32">
      <path d="M22.5 11V8l-6-6H6A2 2 0 0 0 4 4v22a2 2 0 0 0 2 2h6M16.5 2v6h6M9 13h8m-8 5h4" />
      <path
        d="m15.5 29 1.1-5.1 10.3-10.3a1.4 1.4 0 0 1 2 0l1.7 1.7a1.4 1.4 0 0 1 0 2L20.3 27.7zM24.5 16l3.7 3.7"
      />
    </symbol>
    <symbol id="scan" viewBox="0 0 32 32">
      <path
        d="M3 11V6a3 3 0 0 1 3-3h5m10 0h5a3 3 0 0 1 3 3v5m0 10v5a3 3 0 0 1-3 3h-5m-10 0H6a3 3 0 0 1-3-3v-5M9 11h14M9 16h14M9 21h8"
      />
    </symbol>
    <symbol id="index" viewBox="0 0 32 32">
      <path
        d="M13.5 27H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h18a2 2 0 0 1 2 2v7M8 9h.5m4 0H20M8 14h.5m4 0H17M8 19h.5"
      />
      <path
        d="m19 21.5 4.5-4.5a3.8 3.8 0 1 1 5.4 5.4L26 25m-2-1.5L19.5 28a3.8 3.8 0 0 1-5.4-5.4l3-3"
      />
    </symbol>
    <symbol id="spark" viewBox="0 0 32 32">
      <path
        d="M13.3 5.5C15 14 16 15.7 24.5 17.4 16 19.2 15 20.9 13.3 29.5 11.6 21 10.5 19.2 2 17.4 10.5 15.7 11.6 14 13.3 5.5ZM25 1.8c.8 4.4 1.1 4.9 5.4 5.8-4.3.9-4.6 1.4-5.4 5.8-.9-4.4-1.2-4.9-5.5-5.8C23.8 6.7 24.1 6.2 25 1.8Zm1.5 21v6.4M23.3 26h6.4"
      />
    </symbol>
    <symbol id="windows" viewBox="0 0 24 24">
      <path
        stroke="none"
        fill="currentColor"
        d="M1.5 3.8 10.1 2.6v8.7H1.5zm10-1.4L22.5 1v10.3h-11zm-10 10.3h8.6v8.7l-8.6-1.2zm10 0h11V23l-11-1.4z"
      />
    </symbol>
    <symbol id="apple" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        stroke="none"
        d="M16.8.6c.2 1.3-.5 2.8-1.3 3.7-.9 1-2.3 1.7-3.6 1.6-.1-1.4.5-2.8 1.4-3.7C14.2 1.3 15.6.6 16.8.6ZM21.3 17.3c-.4 1.2-1 2.4-1.8 3.5-1 1.3-1.9 2.6-3.4 2.6s-2-1-3.9-1-2.6 1-4 1c-1.5 0-2.5-1.4-3.5-2.8C2.1 16.9 1 11.4 3.5 8.2a5.5 5.5 0 0 1 4.4-2.1c1.5 0 3 .9 4 1 1 0 2.7-1.2 4.6-1.1 1 .1 3 .4 4.3 2.3-3.8 2.3-3.4 7.1.5 9Z"
      />
    </symbol>
    <symbol id="linux" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        stroke="none"
        fill-rule="evenodd"
        d="M12 1c-3.4 0-5 2.3-5 6 0 3-4.6 6.2-4.6 10.7l2.7-2.2C6 12.6 8.6 11 9 8.6L12 10l3-1.4c.4 2.4 3 4 3.9 6.9l2.7 2.2C21.6 13.2 17 10 17 7c0-3.7-1.6-6-5-6Zm-2 3a1 1.4 0 1 0 .01 2.8A1 1.4 0 0 0 10 4Zm4 0a1 1.4 0 1 0 .01 2.8A1 1.4 0 0 0 14 4Zm-4 4 2-1 2 1-2 1ZM5 17c1.6-1 3 1.7 4.2 3.2h5.6C16 18.7 17.4 16 19 17l3.5 4-6 2-2-1H9.5l-2 1-6-2Z"
      />
    </symbol>
    <symbol id="check" viewBox="0 0 24 24"><path d="m4 12 5 5L20 6" /></symbol>
    <symbol id="play" viewBox="0 0 24 24">
      <path
        d="M6.5 4.7c0-1.35 1.45-2.15 2.6-1.47l12 7.3c1.12.68 1.12 2.26 0 2.94l-12 7.3c-1.15.68-2.6-.12-2.6-1.47Z"
        fill="currentColor"
        stroke="none"
      />
    </symbol>
    <symbol id="diagonal" viewBox="0 0 24 24"><path d="M5 19 19 5M6 5h13v13" /></symbol>
    <symbol id="folder" viewBox="0 0 24 24">
      <path
        d="M2 6a2 2 0 0 1 2-2h5l2.5 3H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6Zm0 4h20"
      />
    </symbol>
    <symbol id="verify" viewBox="0 0 24 24">
      <path d="M12 21a9 9 0 1 1 9-9 9 9 0 0 1-9 9Zm-4-9 3 3 5-6" />
    </symbol>
    <symbol id="shield" viewBox="0 0 24 24">
      <path d="M12 2a26 26 0 0 1-8 3v7c0 4 3.6 7.6 8 10 4.4-2.4 8-6 8-10V5a26 26 0 0 1-8-3Z" />
      <path d="m8.5 12 2.5 2.5 5-5" />
    </symbol>
    <symbol id="lock" viewBox="0 0 24 24">
      <rect x="4" y="10" width="16" height="12" rx="2" />
      <path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2" />
    </symbol>
  </svg>
</template>
