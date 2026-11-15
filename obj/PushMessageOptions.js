const moment = require('moment');

class PushMessageOptions{
    constructor({channelTag, title, body, timestamp, isTest=false, talkgroup=''}={}) {
        this.channelTag = channelTag;
        this.timestamp = timestamp ? timestamp : new Date().getTime();
        this.isTest = isTest
        this.talkgroup = talkgroup || '';
        this.title = this._applyTemplate(title);
        this._body = body;
    }

    _applyTemplate(str){
        if (typeof str !== 'string') return str;
        return str.replaceAll('%tg', this.talkgroup).replaceAll('%d', moment(this.timestamp).format('MMMM Do YYYY, H:mm:ss'));
    }

    get body(){
        let b = this._applyTemplate(this._body);
        if(this.isTest)
            b = 'TEST - ' + b;
        return b;
    }

}

module.exports = {PushMessageOptions};