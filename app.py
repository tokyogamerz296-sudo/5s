import os
import re
import json
from functools import wraps
from flask import Flask, render_template, request, jsonify, make_response, redirect, url_for
from supabase import create_client, Client

app = Flask(__name__, static_folder='static', template_folder='templates')

# --- Load Environment Variables ---
if os.path.exists(".env"):
    with open(".env") as f:
        for line in f:
            if "=" in line and not line.startswith("#"):
                k, v = line.strip().split("=", 1)
                os.environ[k.strip()] = v.strip()

supabase_url = os.environ.get("SUPABASE_URL")
supabase_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")

if not supabase_url or not supabase_key:
    raise ValueError("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment variables")

supabase: Client = create_client(supabase_url, supabase_key)

SYSTEM_DOMAINS = {
    "bbinl.site": "Public Domain"
}

# --- Response Headers & Caching ---
@app.after_request
def add_header(response):
    response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    response.headers['Pragma'] = 'no-cache'
    return response

# --- Auth Helper & Middleware ---
def get_auth_token():
    """Extract token from Authorization header or cookie."""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split(" ")[1]
    return request.cookies.get("auth_token")

def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        token = get_auth_token()
        if not token:
            return jsonify({"message": "Unauthorized. Token missing."}), 401
        try:
            user_res = supabase.auth.get_user(token)
            if not user_res or not user_res.user:
                return jsonify({"message": "Invalid or expired session."}), 401
            request.user = user_res.user
        except Exception as e:
            return jsonify({"message": f"Authentication failed: {str(e)}"}), 401
        return f(*args, **kwargs)
    return decorated_function


# --- Frontend Routes ---
@app.route('/')
def index():
    return render_template('index.html')

@app.route('/dashboard')
def dashboard():
    return render_template('dashboard.html')

@app.route('/login')
def login_page():
    return render_template('index.html')  # Modal/page redirect target for 401s


# --- Authentication Endpoints ---
@app.route('/api/auth/signup', methods=['POST'])
def signup():
    data = request.get_json(silent=True) or {}
    email = data.get('email')
    password = data.get('password')

    if not email or not password:
        return jsonify({"message": "Email and password are required."}), 400

    try:
        redirect_to = request.headers.get("Origin") or request.url_root
        res = supabase.auth.sign_up({
            "email": email, 
            "password": password,
            "options": {"redirect_to": redirect_to}
        })
        
        if res.session is None:
            return jsonify({
                "message": "Signup successful! Please check your email to verify your account."
            }), 200

        resp = make_response(jsonify({"user": res.user.id, "session": res.session.access_token}))
        resp.set_cookie('auth_token', res.session.access_token, httponly=True, samesite='Lax')
        return resp
    except Exception as e:
        return jsonify({"message": str(e)}), 400

@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json(silent=True) or {}
    email = data.get('email')
    password = data.get('password')

    if not email or not password:
        return jsonify({"message": "Email and password are required."}), 400

    try:
        res = supabase.auth.sign_in_with_password({"email": email, "password": password})
        resp = make_response(jsonify({"user": res.user.id, "session": res.session.access_token}))
        resp.set_cookie('auth_token', res.session.access_token, httponly=True, samesite='Lax')
        return resp
    except Exception as e:
        return jsonify({"message": str(e)}), 400

@app.route('/api/logout', methods=['POST'])
def logout():
    resp = make_response(jsonify({"success": True, "message": "Logged out successfully."}))
    resp.delete_cookie('auth_token')
    return resp


# --- Domain Management Endpoints ---
@app.route('/api/domains', methods=['GET'])
@login_required
def get_user_domains():
    try:
        domains = supabase.table('domains') \
            .select("*") \
            .eq("user_id", request.user.id) \
            .order("created_at", desc=True) \
            .execute()
            
        return jsonify({"domains": domains.data})
    except Exception as e:
        return jsonify({"message": f"Failed to retrieve domains: {str(e)}"}), 500

@app.route('/api/domains', methods=['POST'])
@login_required
def add_domain():
    data = request.get_json(silent=True) or {}
    raw_domain = data.get("domain", "").strip().lower()
    
    # Strip protocols/paths
    domain_name = re.sub(r'^https?://', '', raw_domain).split('/')[0]

    if not domain_name:
        return jsonify({"message": "Domain is required."}), 400

    # Basic domain format validation
    domain_regex = r'^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$'
    if not re.match(domain_regex, domain_name):
        return jsonify({"message": "Invalid domain structure."}), 400

    try:
        # Check domain duplication
        existing = supabase.table('domains').select("id").eq("domain", domain_name).execute()
        if existing.data:
            return jsonify({"message": "Domain is already registered."}), 400

        insert_data = {
            "user_id": request.user.id,
            "domain": domain_name,
            "is_public": bool(data.get('is_public', False)),
            "imap_email": f"catchall@{domain_name}"
        }
        
        res = supabase.table('domains').insert(insert_data).execute()
        return jsonify(res.data[0] if res.data else {}), 201
    except Exception as e:
        return jsonify({"message": f"Database insertion failed: {str(e)}"}), 500

@app.route('/api/domains/<domain_id>', methods=['DELETE'])
@login_required
def delete_domain(domain_id):
    try:
        supabase.table('domains') \
            .delete() \
            .eq('id', domain_id) \
            .eq('user_id', request.user.id) \
            .execute()
            
        return jsonify({"success": True, "message": "Domain removed successfully."})
    except Exception as e:
        return jsonify({"message": f"Failed to delete domain: {str(e)}"}), 400

@app.route('/api/domains/<domain_id>/visibility', methods=['PATCH'])
@login_required
def toggle_visibility(domain_id):
    data = request.get_json(silent=True) or {}
    is_public = data.get('is_public')

    if is_public is None:
        return jsonify({"message": "Field 'is_public' is required."}), 400

    try:
        res = supabase.table('domains') \
            .update({'is_public': bool(is_public)}) \
            .eq('id', domain_id) \
            .eq('user_id', request.user.id) \
            .execute()
            
        return jsonify({"success": True, "domain": res.data[0] if res.data else {}})
    except Exception as e:
        return jsonify({"message": f"Failed to update visibility: {str(e)}"}), 400

@app.route('/api/domains/public', methods=['GET'])
def get_public_domains():
    public_list = list(SYSTEM_DOMAINS.keys())
    token = get_auth_token()
    user_id = None

    if token:
        try:
            user_res = supabase.auth.get_user(token)
            if user_res and user_res.user:
                user_id = user_res.user.id
        except Exception:
            pass

    try:
        # Fetch globally public user domains
        domains = supabase.table('domains').select("domain").eq("is_public", True).execute()
        db_list = [d['domain'] for d in domains.data]
        public_list.extend(db_list)
        
        # Include current user's private domains for their own drop-down select
        if user_id:
            private_domains = supabase.table('domains') \
                .select("domain") \
                .eq("is_public", False) \
                .eq("user_id", user_id) \
                .execute()
            private_list = [d['domain'] for d in private_domains.data]
            public_list.extend(private_list)
            
        return jsonify(list(dict.fromkeys(public_list)))
    except Exception:
        return jsonify(list(dict.fromkeys(public_list)))


# --- Temporary Inbox & Email API ---
@app.route('/api/get_emails', methods=['GET'])
def get_emails():
    target_email = request.args.get('email', '').strip().lower()
    if not target_email:
        return jsonify({"message": "No email target provided.", "emails": []}), 400

    try:
        res = supabase.table("emails") \
            .select("*") \
            .eq("to_email", target_email) \
            .order("created_at", desc=True) \
            .limit(20) \
            .execute()
        
        email_list = []
        for row in res.data:
            email_list.append({
                "id": row.get('id'),
                "subject": row.get('subject', '(No Subject)'),
                "from": row.get('from_header', 'Unknown Sender'),
                "date": row.get('created_at'),
                "snippet": row.get('snippet', ''),
                "html": row.get('body_html', ''),
                "attachments": []
            })
            
        return jsonify({"emails": email_list})

    except Exception as e:
        return jsonify({"message": f"Database error: {str(e)}", "emails": []}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8000, debug=True)
